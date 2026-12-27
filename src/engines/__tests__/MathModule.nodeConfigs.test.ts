import { describe, it, expect, vi } from 'vitest';
import { MathModule } from '../MathModule';
import { ArithmeticFactory, ComparisonFactory, ProblemTypes } from '../ProblemFactory';
import { SensoryFactory } from '../SensoryFactory';
import { MathBehaviorStrategy } from '../bubble/strategies/MathStrategy';
import type { GameConfig } from '../bubble/types';
import { CURRICULUM } from '../../data/learningPath';
import { INITIAL_CAPABILITY_PROFILE, type UserCapabilityProfile } from '../../types/progress';
import type { LearningNode } from '../../types/learningPath';
import type { ArithmeticProblem } from '../../lib/gameLogic';
import { generateBossGate } from '../../lib/bossGate';
import { SPAWN_CONFIG } from '../../lib/worldConfig';

/**
 * P0 regression (Dec 22-26 nightly E2E + tab freezes on n1_9/n1_10/n2_9/n2_10):
 * `addition_carry` looped forever when max < 51, and `comparison` silently
 * fell through to plain addition. Every untyped node must generate promptly
 * and stay within its max.
 */

const RUNS = 2000;

// Neutral profile: no streak / no failures, so Director.tuneConfig leaves max alone.
const neutralProfile = (level: number): UserCapabilityProfile => ({
    ...INITIAL_CAPABILITY_PROFILE,
    skills: {},
    estimatedLevel: level,
});

const untypedNodes: LearningNode[] = CURRICULUM
    .flatMap(unit => unit.nodes)
    .filter(node => node.config?.type === undefined);

const nodeMax = (node: LearningNode): number | undefined => {
    const max = node.config?.max;
    return typeof max === 'number' ? max : undefined;
};

const makeConfig = (): GameConfig => ({
    modeName: 'test',
    spawnIntervalMs: 1000,
    maxOnScreen: 8,
    distractorRatio: 2,
    baseVelocity: 0.5,
    winCondition: { type: 'target_count' as const, value: 10 },
    failCondition: { type: 'strikes' as const, value: 3 },
    difficultyScale: 'linear' as const,
    levelMultiplier: 1.0,
    theme: 'space',
    vfxEnabled: true,
});

describe('MathModule — learning-path node configs (P0 carry hang)', () => {
    it('covers the mixed challenge/boss nodes', () => {
        const ids = untypedNodes.map(n => n.id);
        for (const id of ['n1_9', 'n1_10', 'n2_9', 'n2_10']) {
            expect(ids).toContain(id);
        }
    });

    it.each(untypedNodes.map((n): [string, LearningNode] => [n.id, n]))(
        '%s generates bounded problems without hanging',
        (_id, node) => {
            const mathModule = new MathModule();
            const level = node.targetLevel ?? 1;
            const max = nodeMax(node);
            const cases: { max: number | undefined; bound: number }[] = max === undefined
                ? [{ max: undefined, bound: Number.POSITIVE_INFINITY }]
                : [
                    { max: Math.max(5, Math.floor(max * 0.8)), bound: max },
                    { max, bound: max },
                    { max: Math.ceil(max * 1.2), bound: Math.ceil(max * 1.2) },
                ];

            for (const c of cases) {
                for (let i = 0; i < RUNS; i++) {
                    const params: Record<string, unknown> = { difficulty: level, ...node.config };
                    if (c.max !== undefined) params.max = c.max;
                    const p = mathModule.generateProblem(neutralProfile(level), params);
                    if (p.type === 'arithmetic' && (p.operator === '+' || p.operator === '-')) {
                        expect(Math.max(p.num1, p.num2, Number(p.answer))).toBeLessThanOrEqual(c.bound);
                    }
                }
            }
        },
        10_000,
    );
});

describe('ArithmeticFactory — addition_carry respects max (direct regression)', () => {
    const factory = new ArithmeticFactory();

    it.each([5, 10, 12, 20, 50, 250, 500])('max %i terminates, fits, and carries', (max) => {
        const start = Date.now();
        for (let i = 0; i < RUNS; i++) {
            const p = factory.generate(3, ProblemTypes.ARITHMETIC_CARRY, { max });
            expect(p.operator).toBe('+');
            expect(p.num1).toBeGreaterThanOrEqual(1);
            expect(p.num2).toBeGreaterThanOrEqual(1);
            expect(p.num1 + p.num2).toBeLessThanOrEqual(max);
            expect(p.answer).toBe(p.num1 + p.num2);
            if (max >= 10 && max < 300) {
                expect((p.num1 % 10) + (p.num2 % 10)).toBeGreaterThanOrEqual(10);
            }
        }
        expect(Date.now() - start).toBeLessThan(2000);
    }, 5_000);
});

describe('ArithmeticFactory — sub_zero respects max (W1.6a)', () => {
    const factory = new ArithmeticFactory();

    it('max 1 floors to the minimal positive subtraction 2 - 1 = 1', () => {
        for (let i = 0; i < RUNS; i++) {
            const p = factory.generate(3, ProblemTypes.SUBTRACTION_ZERO, { max: 1 });
            expect(p.operator).toBe('-');
            expect(p.num1).toBe(2);
            expect(p.num2).toBe(1);
            expect(p.answer).toBe(1);
            expect(p.subType).toBe('simple');
        }
    });

    it.each([8, 10, 20, 50, 100, 250, 500])('max %i stays bounded with a positive answer', (max) => {
        for (let i = 0; i < RUNS; i++) {
            const p = factory.generate(3, ProblemTypes.SUBTRACTION_ZERO, { max });
            expect(p.operator).toBe('-');
            if (max >= 2) {
                expect(p.num1).toBeLessThanOrEqual(max);
            }
            expect(p.num2).toBeGreaterThanOrEqual(1);
            expect(p.answer).toBe(p.num1 - p.num2);
            expect(p.answer).toBeGreaterThanOrEqual(1);
            if (max === 10) {
                expect(p.num1).toBe(10);
                expect(p.subType).toBe('zero');
            }
            if (max === 8) {
                expect(p.subType).toBe('simple');
                expect(p.num1).toBeLessThanOrEqual(8);
            }
            if (max >= 110) {
                expect(Math.floor(p.num1 / 10) % 10).toBe(0);
            }
        }
    });
});

describe('MathModule — supportedTypes whitelist (W1.6b)', () => {
    const UNSUPPORTED: readonly string[] = ['compare', 'series', 'word'];

    it('Set whitelist at level 3 never emits compare/series/word', () => {
        const mathModule = new MathModule();
        for (let i = 0; i < 500; i++) {
            const p = mathModule.generateProblem(neutralProfile(3), {
                difficulty: 3,
                supportedTypes: MathModule.BUBBLE_SUPPORTED_TYPES,
            });
            expect(UNSUPPORTED).not.toContain(p.type);
        }
    });

    it('string[] whitelist at level 3 never emits compare/series/word', () => {
        const mathModule = new MathModule();
        const supportedTypes: string[] = ['addition_simple', 'sub_simple'];
        for (let i = 0; i < 500; i++) {
            const p = mathModule.generateProblem(neutralProfile(3), {
                difficulty: 3,
                supportedTypes,
            });
            expect(UNSUPPORTED).not.toContain(p.type);
        }
    });

    it('non-intersecting whitelist at level 1 stays inside the whitelist (F1.4)', () => {
        const mathModule = new MathModule();
        for (let i = 0; i < 50; i++) {
            const p = mathModule.generateProblem(neutralProfile(1), {
                difficulty: 1,
                supportedTypes: new Set(['multiplication']),
            });
            expect(UNSUPPORTED).not.toContain(p.type);
            expect(p.type).toBe('arithmetic');
        }
    });

    it('empty whitelist falls back to arithmetic addition_simple (F1.4)', () => {
        const mathModule = new MathModule();
        for (let i = 0; i < 50; i++) {
            const p = mathModule.generateProblem(neutralProfile(1), {
                difficulty: 1,
                supportedTypes: new Set<string>(),
            });
            expect(p.type).toBe('arithmetic');
            if (p.type === 'arithmetic') {
                expect(p.operator).toBe('+');
            }
        }
    });

    it('MathBehaviorStrategy passes BUBBLE_SUPPORTED_TYPES on main, relaxed and adjacent-level calls', () => {
        const colliding: ArithmeticProblem = {
            type: 'arithmetic',
            id: 'colliding',
            num1: 4,
            num2: 5,
            operator: '+',
            missing: 'answer',
            answer: 9,
        };
        const spy = vi
            .spyOn(MathModule.prototype, 'generateProblem')
            .mockImplementation(() => ({ ...colliding }));
        try {
            const strategy = new MathBehaviorStrategy();
            const config = makeConfig();

            // Prime recentSignatures with 4 + 5 = 9.
            strategy.regenerateProblem(1, config);
            const primedCalls = spy.mock.calls.length;

            // Every candidate now collides → main loop, relaxed anti-repeat
            // and adjacent-level fallback must all run.
            strategy.regenerateProblem(1, config);
            const collidingCalls = spy.mock.calls.length - primedCalls;
            expect(collidingCalls).toBeGreaterThan(SPAWN_CONFIG.MAX_REGEN_ATTEMPTS);

            const calls = spy.mock.calls;
            expect(calls.length).toBeGreaterThan(SPAWN_CONFIG.MAX_REGEN_ATTEMPTS);
            for (const [, params] of calls) {
                expect(params?.supportedTypes).toBe(MathModule.BUBBLE_SUPPORTED_TYPES);
            }
        } finally {
            spy.mockRestore();
        }
    });

    it('level 1 bubble problems are arithmetic and SensoryFactory target === answer (F2.1)', () => {
        const mathModule = new MathModule();
        for (let i = 0; i < 200; i++) {
            const p = mathModule.generateProblem(neutralProfile(1), {
                difficulty: 1,
                supportedTypes: MathModule.BUBBLE_SUPPORTED_TYPES,
            });
            expect(p.type).toBe('arithmetic');
            expect(SensoryFactory.generateFromProblem(p).target).toBe(p.answer);
        }
    });

    it('generateBossGate passes BUBBLE_SUPPORTED_TYPES on every call (F2.2)', () => {
        const spy = vi.spyOn(MathModule.prototype, 'generateProblem');
        try {
            generateBossGate(3, new MathModule(), neutralProfile(3));
            const calls = spy.mock.calls;
            expect(calls.length).toBeGreaterThan(0);
            for (const [, params] of calls) {
                expect(params?.supportedTypes).toBe(MathModule.BUBBLE_SUPPORTED_TYPES);
            }
        } finally {
            spy.mockRestore();
        }
    });
});

describe('W1.6c — compar* routing, fallback alternation, and perturbation answer', () => {
    it.each(['comparison', 'comparison_complex'])('%s routes to ComparisonFactory within max', (type) => {
        const mathModule = new MathModule();
        for (let i = 0; i < 500; i++) {
            const p = mathModule.generateProblem(neutralProfile(1), { type, max: 20 });
            expect(p.type).toBe('compare');
            if (p.type === 'compare') {
                expect(p.num1).toBeGreaterThanOrEqual(1);
                expect(p.num1).toBeLessThanOrEqual(20);
                expect(p.num2).toBeGreaterThanOrEqual(1);
                expect(p.num2).toBeLessThanOrEqual(20);
            }
        }
    });

    it('MathBehaviorStrategy FALLBACK_PROBLEM alternates 1+2 / 2+1 without consecutive repeats', () => {
        const compare = new ComparisonFactory().generate(1, 'compare', { max: 20 });
        const spy = vi
            .spyOn(MathModule.prototype, 'generateProblem')
            .mockImplementation(() => ({ ...compare }));
        try {
            const strategy = new MathBehaviorStrategy();
            const config = makeConfig();
            const equations: string[] = [];
            for (let step = 0; step < 6; step++) {
                strategy.regenerateProblem(1, config);
                equations.push(String(strategy.getInstructionKey().params?.equation));
                if (step > 0) {
                    expect(strategy.getTargetValue()).toBe(3);
                }
            }
            expect(equations).toEqual([
                '1 + 1 = ?',
                '1 + 2 = ?',
                '2 + 1 = ?',
                '1 + 2 = ?',
                '2 + 1 = ?',
                '1 + 2 = ?',
            ]);
            for (let i = 1; i < equations.length; i++) {
                expect(equations[i]).not.toBe(equations[i - 1]);
            }
        } finally {
            spy.mockRestore();
        }
    });

    it('MathBehaviorStrategy colliding-signature perturbation recomputes the answer (F1.7)', () => {
        const colliding: ArithmeticProblem = {
            type: 'arithmetic',
            id: 'colliding',
            num1: 4,
            num2: 5,
            operator: '+',
            missing: 'answer',
            answer: 9,
        };
        const spy = vi
            .spyOn(MathModule.prototype, 'generateProblem')
            .mockImplementation(() => ({ ...colliding }));
        try {
            const strategy = new MathBehaviorStrategy();
            const config = makeConfig();

            // Prime recentSignatures with 4 + 5 = 9.
            strategy.regenerateProblem(1, config);
            expect(strategy.getTargetValue()).toBe(9);

            // Every candidate collides → perturbation to 4 + 6 must answer 10, not stale 9.
            strategy.regenerateProblem(1, config);
            expect(strategy.getInstructionKey().params?.equation).toBe('4 + 6 = ?');
            expect(strategy.getTargetValue()).toBe(10);
        } finally {
            spy.mockRestore();
        }
    });
});

import { describe, it, expect, vi } from 'vitest';
import { MathModule } from '../MathModule';
import { ArithmeticFactory, ProblemTypes } from '../ProblemFactory';
import { MathBehaviorStrategy } from '../bubble/strategies/MathStrategy';
import { extractNumericAnswer, generateDistractors } from '../invader/useInvaderEngine';
import type { GameConfig } from '../bubble/types';
import { CURRICULUM } from '../../data/learningPath';
import { INITIAL_CAPABILITY_PROFILE, type UserCapabilityProfile } from '../../types/progress';
import type { LearningNode } from '../../types/learningPath';
import type { ArithmeticProblem, ComparisonProblem } from '../../lib/gameLogic';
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

// Minimal valid bubble GameConfig (mirrors bubble/__tests__/spawnOverhaul.test.ts).
const makeBubbleConfig = (): GameConfig => ({
    modeName: 'test',
    spawnIntervalMs: 1000,
    maxOnScreen: 8,
    distractorRatio: 2,
    baseVelocity: 0.5,
    winCondition: { type: 'target_count', value: 10 },
    failCondition: { type: 'strikes', value: 3 },
    difficultyScale: 'linear',
    levelMultiplier: 1.0,
    theme: 'space',
    vfxEnabled: true,
});

const untypedNodes: LearningNode[] = CURRICULUM
    .flatMap(unit => unit.nodes)
    .filter(node => node.config?.type === undefined);

const nodeMax = (node: LearningNode): number | undefined => {
    const max = node.config?.max;
    return typeof max === 'number' ? max : undefined;
};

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
                // max < 300 is routed straight to onesCarryPair (W1.6): ones-column carry.
                expect((p.num1 % 10) + (p.num2 % 10)).toBeGreaterThanOrEqual(10);
            }
        }
        expect(Date.now() - start).toBeLessThan(2000);
    }, 5_000);
});

describe('W1.6 — comparison routing, supportedTypes, sub_zero max, fallback perturbation', () => {
    it.each(['comparison', 'comparison_complex'])("routes type '%s' to ComparisonFactory with bounded operands", (type) => {
        const mathModule = new MathModule();
        for (let i = 0; i < RUNS; i++) {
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

    it('honors supportedTypes = BUBBLE_SUPPORTED_TYPES (never compare/series/word)', () => {
        const mathModule = new MathModule();
        const banned: ReadonlySet<string> = new Set(['compare', 'series', 'word']);
        for (let i = 0; i < 500; i++) {
            const p = mathModule.generateProblem(neutralProfile(3), {
                difficulty: 3,
                supportedTypes: MathModule.BUBBLE_SUPPORTED_TYPES,
            });
            expect(banned.has(p.type)).toBe(false);
        }
    });

    it('accepts supportedTypes as an array', () => {
        const mathModule = new MathModule();
        const supportedTypes: string[] = ['addition_simple'];
        for (let i = 0; i < 200; i++) {
            const p = mathModule.generateProblem(neutralProfile(3), { difficulty: 3, supportedTypes });
            expect(p.type).toBe('arithmetic');
            if (p.type === 'arithmetic') expect(p.operator).toBe('+');
        }
    });

    it.each([10, 20, 50, 100, 250, 500])('sub_zero respects max %i', (max) => {
        const factory = new ArithmeticFactory();
        for (let i = 0; i < RUNS; i++) {
            const p = factory.generate(4, ProblemTypes.SUBTRACTION_ZERO, { max });
            expect(p.operator).toBe('-');
            expect(p.num1).toBeLessThanOrEqual(max);
            expect(p.num2).toBeGreaterThanOrEqual(1);
            expect(p.answer).toBe(p.num1 - p.num2);
            expect(p.answer).toBeGreaterThanOrEqual(1);
            if (max >= 110) {
                // 3-digit path keeps the zero in the tens column (e.g. 203 - 45)
                expect(Math.floor(p.num1 / 10) % 10).toBe(0);
            }
        }
    });

    it('sub_zero at max 10 is a genuine zero-crossing (10 - n)', () => {
        const factory = new ArithmeticFactory();
        for (let i = 0; i < RUNS; i++) {
            const p = factory.generate(4, ProblemTypes.SUBTRACTION_ZERO, { max: 10 });
            expect(p.num1).toBe(10);
            expect(p.subType).toBe('zero');
            expect(p.num2).toBeGreaterThanOrEqual(1);
            expect(p.num2).toBeLessThanOrEqual(9);
            expect(p.answer).toBe(p.num1 - p.num2);
        }
    });

    it("sub_zero at max 8 falls back to a plain subtraction labelled 'simple'", () => {
        const factory = new ArithmeticFactory();
        for (let i = 0; i < RUNS; i++) {
            const p = factory.generate(4, ProblemTypes.SUBTRACTION_ZERO, { max: 8 });
            expect(p.subType).toBe('simple');
            expect(p.num1).toBeLessThanOrEqual(8);
            expect(p.num2).toBeGreaterThanOrEqual(1);
            expect(p.answer).toBe(p.num1 - p.num2);
            expect(p.answer).toBeGreaterThanOrEqual(1);
        }
    });

    it('Math Invaders: comparison answers are non-numeric and never hang generateDistractors', () => {
        const mathModule = new MathModule();
        for (let i = 0; i < 200; i++) {
            const p = mathModule.generateProblem(neutralProfile(1), { type: 'comparison', max: 20 });
            expect(extractNumericAnswer(p)).toBeNull();
            const distractors = generateDistractors(Number(p.answer), 3);
            expect(distractors).toEqual([1, 2, 3]);
            expect(distractors.every(Number.isFinite)).toBe(true);
        }
    });

    it('Math Invaders: BUBBLE_SUPPORTED_TYPES problems always have finite numeric answers', () => {
        const mathModule = new MathModule();
        for (let i = 0; i < 500; i++) {
            const p = mathModule.generateProblem(neutralProfile(3), {
                difficulty: 3,
                supportedTypes: MathModule.BUBBLE_SUPPORTED_TYPES,
            });
            const answer = extractNumericAnswer(p);
            expect(answer).not.toBeNull();
            expect(Number.isFinite(answer)).toBe(true);
        }
    });

    it('MathBehaviorStrategy relaxed and adjacent-level fallbacks all carry the bubble whitelist', () => {
        const repeated: ArithmeticProblem = {
            type: 'arithmetic',
            id: 'forced-4+5',
            num1: 4,
            num2: 5,
            operator: '+',
            missing: 'answer',
            answer: 9,
        };
        const spy = vi.spyOn(MathModule.prototype, 'generateProblem').mockReturnValue(repeated);
        try {
            const strategy = new MathBehaviorStrategy();
            const config = makeBubbleConfig();

            // Prime recentSignatures with arithmetic:4:+:5:9.
            strategy.regenerateProblem(1, config);
            spy.mockClear();

            // Second regeneration keeps colliding: main loop -> relaxed window -> adjacent levels.
            strategy.regenerateProblem(1, config);
            expect(spy.mock.calls.length).toBeGreaterThan(SPAWN_CONFIG.MAX_REGEN_ATTEMPTS);
            for (const [, params] of spy.mock.calls) {
                expect(params?.supportedTypes).toBe(MathModule.BUBBLE_SUPPORTED_TYPES);
            }
        } finally {
            spy.mockRestore();
        }
    });

    it('MathBehaviorStrategy fallback alternates 1+2=3 / 2+1=3 without repeating', () => {
        const compareProblem: ComparisonProblem = {
            type: 'compare',
            id: 'forced-compare',
            num1: 3,
            num2: 5,
            operator: 'compare',
            answer: '<',
        };
        const spy = vi.spyOn(MathModule.prototype, 'generateProblem').mockReturnValue(compareProblem);
        try {
            const strategy = new MathBehaviorStrategy();
            const config = makeBubbleConfig();
            const equations: string[] = [];
            for (let i = 0; i < 6; i++) {
                strategy.regenerateProblem(1, config);
                const instruction = strategy.getInstructionKey();
                expect(instruction.key).toBe('bubble.solveEquation');
                equations.push(String(instruction.params?.equation));
            }

            // Seed fallback (1+1=2) is shown once, then the perturbation alternates.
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
            expect(strategy.getTargetValue()).toBe(3);

            // Every generation call carries the bubble whitelist.
            expect(spy).toHaveBeenCalled();
            for (const [, params] of spy.mock.calls) {
                expect(params?.supportedTypes).toBe(MathModule.BUBBLE_SUPPORTED_TYPES);
            }
        } finally {
            spy.mockRestore();
        }
    });
});

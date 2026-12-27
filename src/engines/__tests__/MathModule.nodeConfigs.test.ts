import { describe, it, expect } from 'vitest';
import { MathModule } from '../MathModule';
import { ArithmeticFactory, ComparisonFactory, ProblemTypes } from '../ProblemFactory';
import { extractNumericAnswer, generateDistractors } from '../invader/useInvaderEngine';
import { CURRICULUM } from '../../data/learningPath';
import { INITIAL_CAPABILITY_PROFILE, type UserCapabilityProfile } from '../../types/progress';
import type { LearningNode } from '../../types/learningPath';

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

    it.each([8, 10, 20, 50, 100, 250, 500])('max %i stays bounded with a positive answer', (max) => {
        for (let i = 0; i < RUNS; i++) {
            const p = factory.generate(3, ProblemTypes.SUBTRACTION_ZERO, { max });
            expect(p.operator).toBe('-');
            expect(p.num1).toBeLessThanOrEqual(max);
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

describe('useInvaderEngine — non-numeric answer guards (W1.6a)', () => {
    it('extractNumericAnswer returns null for a real compare problem', () => {
        const problem = new ComparisonFactory().generate(1, 'compare', { max: 20 });
        expect(extractNumericAnswer(problem)).toBeNull();
    });

    it('generateDistractors(NaN) returns immediately with [1, 2, 3]', () => {
        expect(generateDistractors(Number.NaN, 3)).toEqual([1, 2, 3]);
    });

    it('generateDistractors(5, 3) returns 3 distinct finite non-answers', () => {
        const result = generateDistractors(5, 3);
        expect(result).toHaveLength(3);
        expect(new Set(result).size).toBe(3);
        for (const d of result) {
            expect(Number.isFinite(d)).toBe(true);
            expect(d).not.toBe(5);
        }
    });
});

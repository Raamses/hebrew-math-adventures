import { describe, expect, it } from 'vitest';
import {
    buildAdaptiveB, POOL_FACTOR, STAGE_B_FLOOR, stageBTypeCounts, stageBTypeOf, stageBTypeWeight,
} from '../engine/adaptiveB';
import type { StageBSection } from '../engine/mockB';
import { REASONING_TAGS } from '../engine/mathMakers';
import { getSectionBuilder } from '../engine/sections';
import { mulberry32 } from '../engine/prng';
import { LEARN_COUNT } from '../components/LearnRoute';
import {
    PREP_SCHEMA_VERSION, type PrepAttempt, type PrepItem, type PrepProgressState, type PrepSection, type SkillTag,
} from '../types';

const SECTIONS: readonly StageBSection[] = ['verbal', 'quant', 'figural'];
const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);

const attempt = (section: PrepSection, skill: SkillTag, correct: boolean): PrepAttempt =>
    ({ itemId: `${section}-${skill}-${String(correct)}`, section, skill, correct, ms: 100, at: 0 });

const makeState = (attempts: readonly PrepAttempt[] = [], seenIds: readonly string[] = []): PrepProgressState =>
    ({ schemaVersion: PREP_SCHEMA_VERSION, skills: {}, attempts, mocks: [], seenIds });

const EMPTY = makeState();
/** Every quant reasoning skill answered wrong, everything else in quant right. */
const QUANT_ATTEMPTS: readonly PrepAttempt[] = [
    ...REASONING_TAGS.map(t => attempt('quant', t, false)),
    ...(['number-pattern', 'add', 'sub', 'word-problem', 'picture-puzzle', 'compare', 'money'] as const)
        .map(t => attempt('quant', t, true)),
];
const WEAK_QUANT = makeState(QUANT_ATTEMPTS);

const typesIn = (section: StageBSection, items: readonly PrepItem[]) => {
    const counts = new Map<string, number>();
    for (const item of items) {
        const type = stageBTypeOf(section, item.skill);
        counts.set(type, (counts.get(type) ?? 0) + 1);
    }
    return counts;
};

/** The types the section's own builder offers for this seed (the candidate pool buildAdaptiveB starts from). */
const poolTypes = (section: StageBSection, seed: number) => {
    const build = getSectionBuilder(section);
    return build ? typesIn(section, build(mulberry32(seed), LEARN_COUNT * POOL_FACTOR, new Set())) : new Map<string, number>();
};

describe('B8 buildAdaptiveB seed sweep', () => {
    it.each([...SECTIONS])('%s: LEARN_COUNT items of the section, more slots than types, floor >= 1 per type (seeds 1..20)', section => {
        expect(getSectionBuilder(section)).toBeDefined();
        for (const seed of SEEDS) {
            const items = buildAdaptiveB(section, EMPTY, mulberry32(seed), LEARN_COUNT);
            expect(items, `${section} seed ${seed}`).toHaveLength(LEARN_COUNT);
            items.forEach(item => expect(item.section, item.id).toBe(section));
            const pool = poolTypes(section, seed);
            expect(pool.size, `${section} seed ${seed}`).toBeLessThan(LEARN_COUNT);
            const got = typesIn(section, items);
            for (const type of pool.keys()) expect(got.get(type) ?? 0, `${section} ${type} seed ${seed}`).toBeGreaterThanOrEqual(STAGE_B_FLOOR);
        }
    });

    it('is deterministic for the same seed and state, and orders easy to hard', () => {
        for (const section of SECTIONS) {
            const a = buildAdaptiveB(section, WEAK_QUANT, mulberry32(42), LEARN_COUNT);
            expect(buildAdaptiveB(section, WEAK_QUANT, mulberry32(42), LEARN_COUNT)).toEqual(a);
            a.slice(1).forEach((item, i) => expect(item.difficulty).toBeGreaterThanOrEqual(a[i].difficulty));
        }
    });

    it('stageBTypeCounts: floor per type, sum = count, never past capacity, and ends when the pool is short', () => {
        for (const seed of SEEDS) {
            const counts = stageBTypeCounts(mulberry32(seed), [1, 2, 1.5, 1], [5, 5, 1, 2], 8);
            expect(counts.reduce((s, n) => s + n, 0)).toBe(8);
            counts.forEach((n, i) => {
                expect(n).toBeGreaterThanOrEqual(STAGE_B_FLOOR);
                expect(n).toBeLessThanOrEqual([5, 5, 1, 2][i]);
            });
        }
        expect(stageBTypeCounts(mulberry32(1), [1, 1], [1, 2], 12)).toEqual([1, 2]);
    });
});

describe('B8 weakness is section-isolated', () => {
    it('type weight reads only the section\'s attempts: 2 for all-wrong, 1 for all-right, 1.5 unpracticed', () => {
        expect(stageBTypeWeight('quant', WEAK_QUANT, 'reasoning')).toBe(2);
        expect(stageBTypeWeight('quant', WEAK_QUANT, 'series')).toBe(1);
        expect(stageBTypeWeight('quant', EMPTY, 'reasoning', ['counting'])).toBe(1.5);
        // the same mistakes in Stage-A math do not count for quant
        const inMath = makeState(QUANT_ATTEMPTS.map((a): PrepAttempt => ({ ...a, section: 'math' })));
        expect(stageBTypeWeight('quant', inMath, 'reasoning', ['counting'])).toBe(1.5);
    });

    it('failing quant reasoning shifts the quant mix toward reasoning', () => {
        // weights: reasoning 2 vs 1-1.5 for the rest -> about 2.5 reasoning items a session, against about 2 when neutral
        const N = 300;
        let weak = 0, neutral = 0;
        for (let seed = 1; seed <= N; seed++) {
            weak += typesIn('quant', buildAdaptiveB('quant', WEAK_QUANT, mulberry32(seed), LEARN_COUNT)).get('reasoning') ?? 0;
            neutral += typesIn('quant', buildAdaptiveB('quant', EMPTY, mulberry32(seed), LEARN_COUNT)).get('reasoning') ?? 0;
        }
        expect(weak / N).toBeGreaterThan(neutral / N + 0.2);
    });

    it('quant mistakes leave the verbal and figural draws identical for the same seed', () => {
        for (const seed of SEEDS) {
            for (const section of ['verbal', 'figural'] as const) {
                expect(buildAdaptiveB(section, WEAK_QUANT, mulberry32(seed), LEARN_COUNT))
                    .toEqual(buildAdaptiveB(section, EMPTY, mulberry32(seed), LEARN_COUNT));
            }
        }
    });
});

describe('B8 verbal keeps the seen filter', () => {
    it('never draws a seen bank id while enough unseen items exist', () => {
        const build = getSectionBuilder('verbal');
        const bankIds = [...new Set((build ? build(mulberry32(1), 10000, new Set()) : []).map(i => i.id))];
        expect(bankIds.length).toBeGreaterThan(LEARN_COUNT * 2);
        const seenIds = bankIds.slice(0, bankIds.length - LEARN_COUNT * 2);
        const seen = new Set(seenIds);
        for (const seed of SEEDS) {
            const items = buildAdaptiveB('verbal', makeState([], seenIds), mulberry32(seed), LEARN_COUNT);
            expect(items).toHaveLength(LEARN_COUNT);
            items.forEach(item => expect(seen.has(item.id), item.id).toBe(false));
        }
    });
});

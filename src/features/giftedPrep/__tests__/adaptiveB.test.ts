import { describe, expect, it, vi } from 'vitest';
import { createElement, type ReactNode } from 'react';
import { render, screen } from '@testing-library/react';
import {
    buildAdaptiveB, POOL_FACTOR, STAGE_B_FLOOR, stageBTypeCounts, stageBTypeOf, stageBTypeWeight,
} from '../engine/adaptiveB';
import type { StageBSection } from '../engine/mockB';
import { REASONING_TAGS } from '../engine/mathMakers';
import { difficultyAt, getSectionBuilder, itemNumbers, stemKey } from '../engine/sections';
import { mulberry32 } from '../engine/prng';
import { LEARN_COUNT, LearnRoute } from '../components/LearnRoute';
import { PrepProgressProvider } from '../context/PrepProgressContext';
import {
    PREP_SCHEMA_VERSION, type PrepAttempt, type PrepItem, type PrepProgressState, type PrepSection, type SkillTag,
} from '../types';

// F1.2: a pass-through spy, so LearnRoute's routing is observable; every engine test below runs the real code.
vi.mock('../engine/adaptiveB', async importOriginal => {
    const real = await importOriginal<typeof import('../engine/adaptiveB')>();
    return { ...real, buildAdaptiveB: vi.fn(real.buildAdaptiveB) };
});
vi.mock('@/hooks/useAnalytics', () => ({ useAnalytics: () => ({ logEvent: () => undefined }) }));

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

    it('is deterministic for the same seed and state', () => {
        for (const section of SECTIONS) {
            expect(buildAdaptiveB(section, WEAK_QUANT, mulberry32(42), LEARN_COUNT))
                .toEqual(buildAdaptiveB(section, WEAK_QUANT, mulberry32(42), LEARN_COUNT));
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

describe('B8 the emitted session keeps the curve and the repetition guard (F1.1, F1.3)', () => {
    const CURVE = Array.from({ length: LEARN_COUNT }, (_, k) => difficultyAt(k, LEARN_COUNT));

    it.each(['quant', 'figural'] as const)('%s: 4 x d1, 5 x d2, 3 x d3 in difficultyAt order (seeds 1..20, neutral and weak)', section => {
        expect([1, 2, 3].map(d => CURVE.filter(c => c === d).length)).toEqual([4, 5, 3]);
        for (const state of [EMPTY, WEAK_QUANT]) {
            for (const seed of SEEDS) {
                expect(buildAdaptiveB(section, state, mulberry32(seed), LEARN_COUNT).map(i => i.difficulty), `${section} seed ${seed}`)
                    .toEqual(CURVE);
            }
        }
    });

    it('quant: every stem is new and no item shares a number with the 3 before it (seeds 1..20, neutral and weak)', () => {
        for (const state of [EMPTY, WEAK_QUANT]) {
            for (const seed of SEEDS) {
                const items = buildAdaptiveB('quant', state, mulberry32(seed), LEARN_COUNT);
                expect(new Set(items.map(stemKey)).size, `seed ${seed}`).toBe(items.length);
                items.forEach((item, k) => {
                    const recent = new Set(items.slice(Math.max(0, k - 3), k).flatMap(itemNumbers));
                    expect(itemNumbers(item).filter(n => recent.has(n)), `seed ${seed} slot ${k} ${item.id}`).toEqual([]);
                });
            }
        }
    });
});

describe('B8 weakness is section-isolated', () => {
    it('type weight reads only the section\'s attempts: 2 for all-wrong, 1 for all-right, 1.5 unpracticed', () => {
        expect(stageBTypeWeight('quant', WEAK_QUANT, 'reasoning')).toBe(2);
        expect(stageBTypeWeight('quant', WEAK_QUANT, 'series')).toBe(1);
        expect(stageBTypeWeight('quant', EMPTY, 'reasoning')).toBe(1.5);
        // the same mistakes in Stage-A math do not count for quant
        const inMath = makeState(QUANT_ATTEMPTS.map((a): PrepAttempt => ({ ...a, section: 'math' })));
        expect(stageBTypeWeight('quant', inMath, 'reasoning')).toBe(1.5);
    });

    it('a multi-skill family is weighted by its total accuracy, not its worst skill (F1.6)', () => {
        // 19 right across reasoning skills + 1 wrong: weakness 1/20, not the wrong skill's 1
        const right = Array.from({ length: 19 }, (_, i) => attempt('quant', REASONING_TAGS[i % REASONING_TAGS.length], true));
        const slip = makeState([...right, attempt('quant', 'parity', false)]);
        expect(stageBTypeWeight('quant', slip, 'reasoning')).toBeCloseTo(1.05, 10);
        // single-skill types behave as before
        expect(stageBTypeWeight('quant', slip, 'series')).toBe(1.5);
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

describe('B8 LearnRoute routes Stage-B sections to buildAdaptiveB (F1.2)', () => {
    const renderRoute = (section: PrepSection) => {
        vi.mocked(buildAdaptiveB).mockClear();
        const wrapper = ({ children }: { children: ReactNode }) => createElement(PrepProgressProvider, { profileId: 'b8-route-kid', children });
        render(createElement(LearnRoute, { section, onAgain: () => undefined, onExit: () => undefined }), { wrapper });
    };

    it('quant: the session shows the items buildAdaptiveB returned', () => {
        renderRoute('quant');
        expect(vi.mocked(buildAdaptiveB)).toHaveBeenCalledTimes(1);
        const [section, , , count] = vi.mocked(buildAdaptiveB).mock.calls[0];
        expect([section, count]).toEqual(['quant', LEARN_COUNT]);
        const first = vi.mocked(buildAdaptiveB).mock.results[0].value as PrepItem[];
        const text = screen.getByTestId('prep-learn-session').textContent ?? '';
        first[0].options.forEach(option => expect(text).toContain(option));
    });

    it('math (Stage A) does not use buildAdaptiveB', () => {
        renderRoute('math');
        expect(screen.getByTestId('prep-learn-session')).toBeTruthy();
        expect(vi.mocked(buildAdaptiveB)).not.toHaveBeenCalled();
    });
});

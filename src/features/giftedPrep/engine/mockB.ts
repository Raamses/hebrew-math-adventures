import type { PrepAttempt, PrepItem } from '../types';
import type { SessionAnswer } from '../hooks/usePrepSession';
import { getSectionBuilder, stemKey, type SectionBuilder } from './sections';
import { mistakeDetails } from './mistakeDetails';
import { mulberry32, type Rng } from './prng';

/** The three Stage-B sections, in test order. */
export type StageBSection = 'verbal' | 'quant' | 'figural';

/**
 * Stage-B practice test (ADR vault/decisions/2026-12-gifted-prep-stage-b.md §3): verbal, quant, figural,
 * each opened by one untimed example, then a strict calm timer with free skip and return inside the section.
 */
export interface MockPartB {
    readonly section: StageBSection;
    /** Untimed, unscored, never stored; difficulty 1 when the section has one. */
    readonly example: PrepItem;
    readonly items: readonly PrepItem[];
    readonly seconds: number;
}

export const MOCK_PLAN_B: readonly { readonly section: StageBSection; readonly count: number; readonly seconds: number }[] = [
    { section: 'verbal', count: 10, seconds: 7 * 60 },
    { section: 'quant', count: 10, seconds: 8 * 60 },
    { section: 'figural', count: 8, seconds: 7 * 60 },
];

/** Fixed per-section seeds, so every child sees the same example screen for a section. */
const EXAMPLE_SEEDS: Readonly<Record<StageBSection, number>> = { verbal: 901, quant: 902, figural: 903 };
/** Candidates drawn for the example: procedural builders put difficulty 1 first; a bank deck is searched for one. */
const EXAMPLE_POOL = 50;

/** The example item for a section: the first difficulty-1 candidate, else the first candidate (none if empty). */
export function drawExample(section: StageBSection, build: SectionBuilder): PrepItem | undefined {
    const pool = build(mulberry32(EXAMPLE_SEEDS[section]), EXAMPLE_POOL, new Set());
    return pool.find(it => it.difficulty === 1) ?? pool[0];
}

/**
 * Timed items without the example (same id or same question), `count` long when the builder has enough.
 * A clash with the example is rare; the fallback redraws `count + 1` and drops the clash, which keeps a full,
 * example-free item set but does not promise that each procedural slot keeps its exact difficulty position.
 */
function drawTimed(build: SectionBuilder, rng: Rng, count: number, seen: ReadonlySet<string>, example: PrepItem): PrepItem[] {
    const exclude = new Set([...seen, example.id]);
    const key = stemKey(example);
    const clean = (list: readonly PrepItem[]) => list.filter(i => i.id !== example.id && stemKey(i) !== key);
    const first = build(rng, count, exclude);
    const kept = clean(first);
    if (kept.length === first.length) return kept;
    return clean(build(rng, count + 1, exclude)).slice(0, count);
}

/** Sections with content, in plan order; a section without a builder or items is left out, not faked. */
export function buildMockB(
    rng: Rng,
    seen: ReadonlySet<string>,
    builderOf: (s: StageBSection) => SectionBuilder | undefined = getSectionBuilder,
): MockPartB[] {
    return MOCK_PLAN_B.flatMap(({ section, count, seconds }) => {
        const build = builderOf(section);
        if (!build) return [];
        const example = drawExample(section, build);
        if (!example) return [];
        const items = drawTimed(build, rng, count, seen, example);
        return items.length ? [{ section, example, items, seconds }] : [];
    });
}

/** One answer per timed item, in order; `null` = left blank (counts as not correct). Used for scoring. */
export function buildMockBAnswers(items: readonly PrepItem[], choices: readonly (number | null)[]): SessionAnswer[] {
    return items.map((item, i) => {
        const chosen = choices[i] ?? null;
        return { itemId: item.id, chosen, correct: chosen === item.answerIndex };
    });
}

/** Indexes of the timed items that have an answer, in order. Blank items are scored but never logged. */
export function answeredIndexes(items: readonly PrepItem[], choices: readonly (number | null)[]): number[] {
    return items.flatMap((_, i) => ((choices[i] ?? null) === null ? [] : [i]));
}

/**
 * Attempt-log rows for a finished section, one per ANSWERED timed item (same order as `answeredIndexes`);
 * wrong ones carry the G7.2 snapshot. Blank items never reach attempts, seenIds or the parent mistakes list.
 */
export function mockBAttempts(
    items: readonly PrepItem[],
    choices: readonly (number | null)[],
    ms: readonly number[],
    at: number,
): PrepAttempt[] {
    const answers = buildMockBAnswers(items, choices);
    return answeredIndexes(items, choices).map((i): PrepAttempt => {
        const item = items[i];
        const a = answers[i];
        return {
            itemId: item.id, section: item.section, skill: item.skill, correct: a.correct, ms: Math.max(0, Math.round(ms[i] ?? 0)), at, mode: 'mock',
            ...(a.correct ? {} : mistakeDetails(item, a.chosen)),
        };
    });
}

export const countBlanks = (choices: readonly (number | null)[]): number => choices.filter(c => c === null).length;

/** Strip cell look: neutral throughout (no red / amber); active is indigo, answered is teal, blank is plain. */
export function navCellClass(active: boolean, answered: boolean): string {
    if (active) return 'border-indigo-500 bg-indigo-50 text-indigo-700';
    if (answered) return 'border-teal-400 bg-teal-50 text-teal-800';
    return 'border-slate-200 bg-white text-slate-500';
}

/** Locale key (under `prep.mockB`) for a strip cell's accessible name, so state is never colour-only. */
export const navLabelKey = (answered: boolean): 'navAnswered' | 'navOpen' => (answered ? 'navAnswered' : 'navOpen');

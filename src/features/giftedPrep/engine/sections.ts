import type { Difficulty, PrepItem, PrepSection } from '../types';
import { mathItem } from './arithmetic';
import {
    ANALOGY_ITEMS, LANGUAGE_ITEMS, READING_PASSAGES, VERBAL_ODD_ONE_OUT_ITEMS, languageItems, readingItems,
    type BankAnalogyItem, type BankLanguageItem, type BankPassage, type BankVerbalOddOneOutItem,
} from './bank';
import { exerciseItem, missingItem, wordItem } from './arithmetic';
import { balanceItem } from './mathCompare';
import { numberSeriesV2Item } from './numberSeries';
import { storyItem } from './mathWorld';
import { numberPictureItem } from './pictures';
import { figuralItem, type FiguralFamily } from './figuralBuild';
import { intBetween, type Rng } from './prng';
import { pyramidText, triangleText } from './mistakeDetails';
import { NUMBER_SENSE_TAGS, REASONING_TAGS, NUMBER_SENSE_MAKERS, REASONING_MAKERS } from './mathMakers';

/** Builds `count` items for one section. `seen` holds bank ids the child answered recently. */
export type SectionBuilder = (rng: Rng, count: number, seen: ReadonlySet<string>) => PrepItem[];

/** Order matches the Stage-A booklet: reading first, then math. Language is practice-only. */
export const SECTION_ORDER: readonly PrepSection[] = ['reading', 'language', 'math'];

/** Stage-B track (ADR vault/decisions/2026-12-gifted-prep-stage-b.md (PR #335)); a tile shows only when its builder exists. */
export const STAGE_B_ORDER: readonly PrepSection[] = ['verbal', 'quant', 'figural'];

export const SECTION_EMOJI: Readonly<Record<PrepSection, string>> = {
    reading: '📖',
    language: '🔤',
    math: '🔢',
    verbal: '🗣️',
    quant: '🧮',
    figural: '🔷',
};

/** Easy → harder within a session: first third difficulty 1, last quarter difficulty 3. */
export function difficultyAt(i: number, count: number): Difficulty {
    if (i < Math.ceil(count / 3)) return 1;
    if (i >= count - Math.floor(count / 4)) return 3;
    return 2;
}

/** All numbers an item shows (operands, series terms and result), used by the repetition guard. */
export function itemNumbers(item: PrepItem): number[] {
    const text = `${item.stem.equation ?? ''} ${(item.stem.pictureLines ?? []).join(' ')} ${(item.stem.series ?? []).join(' ')} ${item.stem.pyramid ? pyramidText(item.stem.pyramid) : ''} ${item.stem.triangle ? triangleText(item.stem.triangle) : ''} ${item.stem.text ?? ''} ${item.options[item.answerIndex]}`;
    return (text.match(/\d+/g) ?? []).map(Number);
}

const GUARD = 3;
/** What makes two items "the same question": the equation, picture or number series, else the text plus its options
 * (compare / odd-one-out items share one stem text, so the options tell them apart). */
export const stemKey = (item: PrepItem) => item.stem.equation ?? item.stem.pictureLines?.join('|') ?? item.stem.series?.join('|')
    ?? (item.stem.pyramid && pyramidText(item.stem.pyramid))
    ?? (item.stem.triangle?.some(c => c) ? `${triangleText(item.stem.triangle)}|${item.stem.text}` : undefined)
    ?? `${item.stem.text ?? item.id}|${[...item.options].sort().join(',')}`;
const MAX_TRIES = 30;

/**
 * Repetition guard (vault/rules/math-curriculum.md): a new item that shares an operand or result
 * with any of the last GUARD items, or repeats an earlier item of the session, is regenerated (up
 * to MAX_TRIES) before being accepted. `make` builds one item from a seed, difficulty and its
 * index in the session (the adaptive math builder varies makers by index).
 */
export function buildGuarded(
    rng: Rng, count: number,
    make: (seed: number, difficulty: Difficulty, i: number) => PrepItem,
): PrepItem[] {
    const out: PrepItem[] = [];
    for (let i = 0; i < count; i++) {
        const recent = new Set(out.slice(-GUARD).flatMap(itemNumbers));
        const shown = new Set(out.map(stemKey));
        const clashes = (it: PrepItem) => shown.has(stemKey(it)) || itemNumbers(it).some(n => recent.has(n));
        let item = make(intBetween(rng, 1, 2 ** 31 - 2), difficultyAt(i, count), i);
        for (let t = 0; t < MAX_TRIES && clashes(item); t++) {
            item = make(intBetween(rng, 1, 2 ** 31 - 2), difficultyAt(i, count), i);
        }
        out.push(item);
    }
    return out;
}

/**
 * Swap a trailing hardest (d3) item with the last medium (d2) item whose swap introduces no new
 * repetition-guard clash (within GUARD slots of either destination), so Learn ends on a confident note.
 */
export function finishOnMedium(items: readonly PrepItem[]): readonly PrepItem[] {
    const lastIdx = items.length - 1;
    if (items.length < 2 || items[lastIdx].difficulty !== 3) return items;
    const tailNums = new Set(itemNumbers(items[lastIdx]));
    const hasClash = (nums: ReadonlySet<number>, destIdx: number, otherIdx: number): boolean => {
        const start = Math.max(0, destIdx - GUARD);
        const end = Math.min(lastIdx, destIdx + GUARD);
        for (let j = start; j <= end; j++) {
            if (j === destIdx || j === otherIdx) continue;
            if (itemNumbers(items[j]).some(n => nums.has(n))) return true;
        }
        return false;
    };
    for (let i = lastIdx - 1; i >= 0; i--) {
        if (items[i].difficulty !== 2) continue;
        const candNums = new Set(itemNumbers(items[i]));
        if (!hasClash(tailNums, i, lastIdx) && !hasClash(candNums, lastIdx, i)) {
            const next = [...items];
            [next[i], next[lastIdx]] = [next[lastIdx], next[i]];
            return next;
        }
    }
    return items;
}

/**
 * Procedural math with the repetition guard: `seen` holds bank ids, which procedural items do not
 * have, so it is not used here.
 */
export const buildMath: SectionBuilder = (rng, count) =>
    buildGuarded(rng, count, (seed, difficulty) => mathItem(seed, difficulty));

type Maker = (seed: number, difficulty: Difficulty) => PrepItem;
const NUMBER_SENSE: readonly Maker[] = NUMBER_SENSE_TAGS.filter(t => t !== 'number-pattern')
    .map(t => NUMBER_SENSE_MAKERS[t]);   // F2.2: byte-identical with the reviewed 8dfb76d mix ('number-pattern' stays a series slot)
const REASONING: readonly Maker[] = REASONING_TAGS.map(t => REASONING_MAKERS[t]);
const pickBy = (list: readonly Maker[], seed: number): Maker => list[seed % list.length];

/** Per 10 items (ADR vault/decisions/2026-12-gifted-prep-stage-b.md §2, PR #335): 2 series, 2 arithmetic, 2 word, 1 picture, 1 number sense, 2 reasoning.
 * Both series slots are number series v2 (B4, ADR §6): interleaved from d2, so a 10-item session (slot 5 is d2) has one. */
const QUANT_SLOTS: readonly Maker[] = [
    numberSeriesV2Item, exerciseItem, wordItem, numberPictureItem, (s, d) => pickBy(NUMBER_SENSE, s)(s, d),
    numberSeriesV2Item, (s, d) => (s % 2 === 0 ? missingItem : balanceItem)(s, d), storyItem,
    (s, d) => pickBy(REASONING, s)(s, d), (s, d) => pickBy(REASONING, s >> 4)(s, d),
];

/** Quant: procedural math minus shape puzzles, with the repetition guard. Items carry `section: 'quant'`. */
export const buildQuant: SectionBuilder = (rng, count) =>
    buildGuarded(rng, count, (seed, difficulty, i) => ({ ...QUANT_SLOTS[i % QUANT_SLOTS.length](seed, difficulty), section: 'quant' }));

/**
 * Per 8 items (ADR 2026-12-gifted-prep-stage-b §2): 3 series (v2, B3), 3 matrices (v2, B2), 1 odd, 1 analogy.
 * Series sit in slots 0, 3 and 6, so a session opens with one and they are spread through it.
 */
export const FIGURAL_SLOTS: readonly FiguralFamily[] = ['series', 'matrix', 'odd', 'series', 'matrix', 'analogy', 'series', 'matrix'];

/** Figural: shape puzzles only (v2 series, v2 matrices, odd one out, analogies), with the repetition guard; `section: 'figural'`. */
export const buildFigural: SectionBuilder = (rng, count) =>
    buildGuarded(rng, count, (seed, difficulty, i) => figuralItem(seed, difficulty, FIGURAL_SLOTS[i % FIGURAL_SLOTS.length]));

/**
 * Builder map for the given banks: a bank section lights up only once Ram's review promoted at least one
 * item into content/he/ (empty pool -> section absent -> "soon" in the hub). Exported for tests.
 * Pooling per ADR 2026-12-gifted-prep-stage-b §2 (PR #335, D2: "shared, not moved"): `verbal` and
 * `language` draw the SAME Stage-A pool (word-meaning + sentence-completion + analogies); only the
 * recorded `section` differs, and B8 splits Stage-A/Stage-B attempts by `attempt.section`.
 * `verbal-odd-one-out` (C4) is Stage-B-only: it joins `verbal` and never enters `language`.
 */
export function makeBuilders(
    passages: readonly BankPassage[],
    items: readonly BankLanguageItem[],
    analogies: readonly BankAnalogyItem[] = [],
    oddOneOut: readonly BankVerbalOddOneOutItem[] = [],
): Partial<Record<PrepSection, SectionBuilder>> {
    const sharedPool: readonly (BankLanguageItem | BankAnalogyItem)[] = [...items, ...analogies];
    const verbalPool: readonly (BankLanguageItem | BankAnalogyItem | BankVerbalOddOneOutItem)[] = [...sharedPool, ...oddOneOut];
    return {
        math: buildMath,
        quant: buildQuant,
        // procedural, so always present (B2); its series slots come from figureSeries2.ts (B3)
        figural: buildFigural,
        ...(verbalPool.length > 0 ? { verbal: (rng: Rng, n: number, seen: ReadonlySet<string>) => languageItems(rng, n, seen, verbalPool, 'verbal') } : {}),
        ...(passages.length > 0 ? { reading: (rng: Rng, n: number, seen: ReadonlySet<string>) => readingItems(rng, n, seen, passages) } : {}),
        ...(sharedPool.length > 0 ? { language: (rng: Rng, n: number, seen: ReadonlySet<string>) => languageItems(rng, n, seen, sharedPool) } : {}),
    };
}

const BUILDERS = makeBuilders(READING_PASSAGES, LANGUAGE_ITEMS, ANALOGY_ITEMS, VERBAL_ODD_ONE_OUT_ITEMS);

export function getSectionBuilder(section: PrepSection): SectionBuilder | undefined {
    return BUILDERS[section];
}

import type { Difficulty, PrepItem, PrepSection } from '../types';
import { mathItem } from './arithmetic';
import { ANALOGY_ITEMS, LANGUAGE_ITEMS, READING_PASSAGES, languageItems, readingItems, type BankAnalogyItem, type BankLanguageItem, type BankPassage } from './bank';
import { exerciseItem, missingItem, wordItem } from './arithmetic';
import { balanceItem, compareItem } from './mathCompare';
import { doubleHalfItem, placeValueItem } from './mathNumberSense';
import { oddOneOutItem, sequenceItem } from './mathPatterns';
import { moneyItem, storyItem } from './mathWorld';
import { backwardsItem, countingItem, positionItem, sumDifferenceItem } from './mathReasoning';
import { calendarItem, parityItem, pyramidItem } from './mathReasoning2';
import { cluesItem, hiddenDigitItem, machineItem } from './mathReasoning3';
import { scalesItem, triangleItem } from './mathReasoning4';
import { logicItem } from './mathReasoning5';
import { equalizeItem, legsItem } from './mathReasoning6';
import { numberPictureItem } from './pictures';
import { intBetween, type Rng } from './prng';
import { pyramidText, triangleText } from './mistakeDetails';

/** Builds `count` items for one section. `seen` holds bank ids the child answered recently. */
export type SectionBuilder = (rng: Rng, count: number, seen: ReadonlySet<string>) => PrepItem[];

/** Order matches the Stage-A booklet: reading first, then math. Language is practice-only. */
export const SECTION_ORDER: readonly PrepSection[] = ['reading', 'language', 'math'];

/** Stage-B track (ADR 2026-12-gifted-prep-stage-b §2); a tile shows only when its builder exists. */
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

/** All numbers an item shows (operands and result), used by the repetition guard. */
export function itemNumbers(item: PrepItem): number[] {
    const text = `${item.stem.equation ?? ''} ${(item.stem.pictureLines ?? []).join(' ')} ${item.stem.pyramid ? pyramidText(item.stem.pyramid) : ''} ${item.stem.triangle ? triangleText(item.stem.triangle) : ''} ${item.stem.text ?? ''} ${item.options[item.answerIndex]}`;
    return (text.match(/\d+/g) ?? []).map(Number);
}

const GUARD = 3;
/** What makes two items "the same question": the equation or picture, else the text plus its options
 * (compare / odd-one-out items share one stem text, so the options tell them apart). */
export const stemKey = (item: PrepItem) => item.stem.equation ?? item.stem.pictureLines?.join('|')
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
 * Procedural math with the repetition guard: `seen` holds bank ids, which procedural items do not
 * have, so it is not used here.
 */
export const buildMath: SectionBuilder = (rng, count) =>
    buildGuarded(rng, count, (seed, difficulty) => mathItem(seed, difficulty));

type Maker = (seed: number, difficulty: Difficulty) => PrepItem;
const NUMBER_SENSE: readonly Maker[] = [compareItem, oddOneOutItem, placeValueItem, doubleHalfItem, moneyItem];
const REASONING: readonly Maker[] = [
    backwardsItem, sumDifferenceItem, positionItem, countingItem, parityItem, pyramidItem, calendarItem,
    machineItem, hiddenDigitItem, cluesItem, scalesItem, triangleItem, logicItem, equalizeItem, legsItem,
];
const pickBy = (list: readonly Maker[], seed: number): Maker => list[seed % list.length];

/** Per 10 items (ADR Stage B §2): 2 series, 2 arithmetic, 2 word, 1 number picture (never a shape puzzle), 3 reasoning. */
const QUANT_SLOTS: readonly Maker[] = [
    sequenceItem, exerciseItem, wordItem, numberPictureItem, (s, d) => pickBy(NUMBER_SENSE, s)(s, d),
    sequenceItem, (s, d) => (s % 2 === 0 ? missingItem : balanceItem)(s, d), storyItem,
    (s, d) => pickBy(REASONING, s)(s, d), (s, d) => pickBy(REASONING, s >> 4)(s, d),
];

/** Quant: procedural math minus shape puzzles, with the repetition guard. Items carry `section: 'quant'`. */
export const buildQuant: SectionBuilder = (rng, count) =>
    buildGuarded(rng, count, (seed, difficulty, i) => ({ ...QUANT_SLOTS[i % QUANT_SLOTS.length](seed, difficulty), section: 'quant' }));

/**
 * Builder map for the given banks: a bank section lights up only once Ram's review promoted at least one
 * item into content/he/ (empty pool -> section absent -> "soon" in the hub). Exported for tests.
 */
export function makeBuilders(
    passages: readonly BankPassage[],
    items: readonly BankLanguageItem[],
    analogies: readonly BankAnalogyItem[] = [],
): Partial<Record<PrepSection, SectionBuilder>> {
    const combinedLanguage: readonly (BankLanguageItem | BankAnalogyItem)[] = [...items, ...analogies];
    return {
        math: buildMath,
        quant: buildQuant,
        // figural is not registered until B2: no tile, no placeholder
        ...(combinedLanguage.length > 0 ? { verbal: (rng: Rng, n: number, seen: ReadonlySet<string>) => languageItems(rng, n, seen, combinedLanguage, 'verbal') } : {}),
        ...(passages.length > 0 ? { reading: (rng: Rng, n: number, seen: ReadonlySet<string>) => readingItems(rng, n, seen, passages) } : {}),
        ...(combinedLanguage.length > 0 ? { language: (rng: Rng, n: number, seen: ReadonlySet<string>) => languageItems(rng, n, seen, combinedLanguage) } : {}),
    };
}

const BUILDERS = makeBuilders(READING_PASSAGES, LANGUAGE_ITEMS, ANALOGY_ITEMS);

export function getSectionBuilder(section: PrepSection): SectionBuilder | undefined {
    return BUILDERS[section];
}

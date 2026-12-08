import type { Difficulty, PrepItem } from '../types';
import { compareItem } from './mathCompare';
import { doubleHalfItem, placeValueItem } from './mathNumberSense';
import { oddOneOutItem, sequenceItem } from './mathPatterns';
import { moneyItem } from './mathWorld';
import { backwardsItem, countingItem, positionItem, sumDifferenceItem } from './mathReasoning';
import { calendarItem, parityItem, pyramidItem } from './mathReasoning2';
import { cluesItem, hiddenDigitItem, machineItem } from './mathReasoning3';
import { scalesItem, triangleItem } from './mathReasoning4';
import { logicItem } from './mathReasoning5';
import { equalizeItem, legsItem } from './mathReasoning6';

/** Shared by the adaptive selector (engine/adaptive.ts) and the Stage-B quant slots (engine/sections.ts). */

type Maker = (seed: number, difficulty: Difficulty) => PrepItem;

export const NUMBER_SENSE_TAGS = [
    'number-pattern', 'compare', 'odd-one-out', 'place-value', 'double-half', 'money',
] as const;
export type NumberSenseTag = typeof NUMBER_SENSE_TAGS[number];

/** C3 non-routine reasoning types: REASONING_PER_SESSION of them per session, weighted by weakness. */
export const REASONING_TAGS = [
    'work-backwards', 'sum-difference', 'position', 'counting', 'parity', 'number-wall', 'calendar',
    'number-machine', 'hidden-digit', 'clues', 'scales', 'magic-triangle', 'logic-grid', 'fair-share', 'heads-legs',
] as const;
export type ReasoningTag = typeof REASONING_TAGS[number];

/** Maker for each number-sense tag; also drives sections.ts quant slots. */
export const NUMBER_SENSE_MAKERS: Readonly<Record<NumberSenseTag, Maker>> = {
    'number-pattern': sequenceItem,
    compare: compareItem,
    'odd-one-out': oddOneOutItem,
    'place-value': placeValueItem,
    'double-half': doubleHalfItem,
    money: moneyItem,
};

/** Maker for each reasoning tag; also drives sections.ts quant slots. */
export const REASONING_MAKERS: Readonly<Record<ReasoningTag, Maker>> = {
    'work-backwards': backwardsItem,
    'sum-difference': sumDifferenceItem,
    position: positionItem,
    counting: countingItem,
    parity: parityItem,
    'number-wall': pyramidItem,
    calendar: calendarItem,
    'number-machine': machineItem,
    'hidden-digit': hiddenDigitItem,
    clues: cluesItem,
    scales: scalesItem,
    'magic-triangle': triangleItem,
    'logic-grid': logicItem,
    'fair-share': equalizeItem,
    'heads-legs': legsItem,
};

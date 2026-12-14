import type { Difficulty, PrepItem } from '../types';
import { ltr } from './arithmeticExplain';
import { intBetween, mulberry32, shuffleOptions, type Rng } from './prng';

/**
 * Quant number series v2 (ADR vault/decisions/2026-12-gifted-prep-stage-b.md §4, §6).
 * d1: one constant step (up or down), 5 shown terms, 0–100.
 * d2: two interleaved arithmetic series, 7 shown terms `[a0, b0, a1, b1, a2, b2, a3]`, the asked term is b3; 0–100.
 * d3: as d2 with bigger steps, often in opposite directions; 0–200.
 * With dA ≠ dB the merged row is not constant-step, not an alternating 2-step (that needs dA = dB) and has
 * no constant second difference, so `interleaved` is the only rule that fits and the key is unique
 * (proved by the brute-force oracle in __tests__/numberSeries.test.tsx).
 * Terms come out in logical order with '?' last; ItemStem draws them right to left (§4).
 */

const STEM_TEXT = 'איזה מספר בא אחר כך?';
const STEM_NIQQUD = 'אֵיזֶה מִסְפָּר בָּא אַחַר כָּךְ?';

/** Largest number a difficulty may show or ask (ADR §6). */
export const SERIES_MAX: Readonly<Record<Difficulty, number>> = { 1: 100, 2: 100, 3: 200 };

const signed = (rng: Rng, lo: number, hi: number, sign: 1 | -1): number => sign * intBetween(rng, lo, hi);
const randomSign = (rng: Rng): 1 | -1 => (rng() < 0.5 ? 1 : -1);

/** A start so that `count` terms with step `d` stay inside 0..max. */
const startFor = (rng: Rng, d: number, count: number, max: number): number =>
    d >= 0 ? intBetween(rng, 0, max - (count - 1) * d) : intBetween(rng, (count - 1) * -d, max);

const termsOf = (start: number, d: number, count: number): number[] => Array.from({ length: count }, (_, k) => start + k * d);

/** "מוסיפים 4" / "מורידים 4", the step size isolated LTR. */
const stepWords = (d: number): string => `${d > 0 ? 'מוסיפים' : 'מורידים'} ${ltr(String(Math.abs(d)))}`;
const stepEquation = (from: number, d: number): string => ltr(`${from} ${d > 0 ? '+' : '−'} ${Math.abs(d)} = ${from + d}`);
/** Each number its own LTR run, joined in the RTL flow, so the list reads right to left like the row. */
const numberList = (ns: readonly number[]): string => ns.map(n => ltr(String(n))).join(', ');

/** Three distinct wrong answers in 0..max: the given slips first, then near numbers. */
function pickDistractors(key: number, max: number, slips: readonly number[]): number[] {
    const near = [3, -3, 4, -4, 5, -5, 6, -6, 10, -10].map(o => key + o);
    const out: number[] = [];
    for (const c of [...slips, ...near]) {
        if (out.length === 3) break;
        if (Number.isInteger(c) && c >= 0 && c <= max && c !== key && !out.includes(c)) out.push(c);
    }
    return out;
}

interface Built {
    readonly shown: readonly number[];
    readonly key: number;
    readonly slips: readonly number[];
    readonly explanation: string;
}

function constantStep(rng: Rng): Built {
    const max = SERIES_MAX[1];
    const d = signed(rng, 1, 9, randomSign(rng));
    const t = termsOf(startFor(rng, d, 6, max), d, 6);
    const shown = t.slice(0, 5), key = t[5], last = t[4];
    return {
        shown, key,
        // went the wrong way; off by one; one step too many; off by two
        slips: [last - d, key + 1, key - 1, last + d + 1, key + 2, key - 2],
        explanation: `בכל צעד ${stepWords(d)}: ${stepEquation(last, d)}. לכן המספר הבא הוא ${ltr(String(key))}.`,
    };
}

/** Step pairs per difficulty: d2 both the same way with small steps, d3 bigger steps and mostly opposite ways. */
function steps(rng: Rng, difficulty: 2 | 3): readonly [number, number] {
    if (difficulty === 2) {
        const sign = randomSign(rng);
        const dA = signed(rng, 2, 10, sign);
        let dB = signed(rng, 2, 10, sign);
        if (dB === dA) dB = dA > 0 ? (dA === 10 ? 2 : dA + 1) : (dA === -10 ? -2 : dA - 1);
        return [dA, dB];
    }
    const signA = randomSign(rng);
    const signB = rng() < 0.65 ? (signA === 1 ? -1 : 1) : signA;
    const dA = signed(rng, 3, 20, signA);
    let dB = signed(rng, 3, 20, signB);
    if (dB === dA) dB = dA > 0 ? (dA === 20 ? 3 : dA + 1) : (dA === -20 ? -3 : dA - 1);
    return [dA, dB];
}

function interleaved(rng: Rng, difficulty: 2 | 3): Built {
    const max = SERIES_MAX[difficulty];
    for (;;) {
        const [dA, dB] = steps(rng, difficulty);
        const a = termsOf(startFor(rng, dA, 4, max), dA, 4);
        const b = termsOf(startFor(rng, dB, 4, max), dB, 4);
        const shown = [a[0], b[0], a[1], b[1], a[2], b[2], a[3]];
        // two equal neighbours read like a pause in one series, which blurs the two-series idea: draw again
        if (shown.some((n, i) => i > 0 && n === shown[i - 1])) continue;
        const key = b[3];
        return {
            shown, key,
            // the other series' next term; A's step used on B; off by one; off by two
            slips: [a[3] + dA, b[2] + dA, key + 1, key - 1, key + 2, key - 2],
            explanation: 'כאן שתי סדרות משולבות. '
                + `במקומות האי־זוגיים (הראשון, השלישי...): ${numberList(a)}, בכל פעם ${stepWords(dA)}. `
                + `ובמקומות הזוגיים (השני, הרביעי...): ${numberList(b.slice(0, 3))}, בכל פעם ${stepWords(dB)}. `
                + `המספר הבא נמצא במקום זוגי: ${stepEquation(b[2], dB)}, ולכן התשובה היא ${ltr(String(key))}.`,
        };
    }
}

/** One quant number-series v2 item (`math-sequence`, skill `number-pattern`); options[answerIndex] is the key. */
export function numberSeriesV2Item(seed: number, difficulty: Difficulty): PrepItem {
    const rng = mulberry32(seed);
    const built = difficulty === 1 ? constantStep(rng) : interleaved(rng, difficulty);
    const wrong = pickDistractors(built.key, SERIES_MAX[difficulty], built.slips);
    const { options, answerIndex } = shuffleOptions(rng, [built.key, ...wrong].map(String), 0);
    return {
        id: `quant-series:${difficulty}:${seed}`,
        kind: 'math-sequence',
        section: 'quant',
        skill: 'number-pattern',
        difficulty,
        stem: { text: STEM_TEXT, textNiqqud: STEM_NIQQUD, series: [...built.shown.map(String), '?'] },
        options,
        answerIndex,
        explanation: built.explanation,
        source: 'procedural',
        seed,
    };
}

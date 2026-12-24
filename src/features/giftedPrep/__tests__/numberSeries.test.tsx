import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ItemStem } from '../components/ItemStem';
import { buildReadAloudText } from '../components/ReadAloudButton';
import { questionText } from '../engine/mistakeDetails';
import { interleaved as buildInterleaved, numberSeriesV2Item, SERIES_MAX } from '../engine/numberSeries';
import { buildQuant, itemNumbers, stemKey } from '../engine/sections';
import { stripNiqqud } from '../engine/niqqud';
import { mulberry32 } from '../engine/prng';
import type { PrepItem, PrepStem } from '../types';
import { oracle } from './mathOracles';

/** ADR 2026-12-gifted-prep-stage-b §6: 3,000 seeds × 3 difficulties. PREP_SWEEP lowers it for local runs only. */
const SEEDS = Number(process.env.PREP_SWEEP ?? 3_000);
const noSeen = new Set<string>();

// Independent brute-force rule oracle: it knows nothing about how the generator builds a row.
type Row = readonly number[];
const diffs = (s: Row): number[] => s.slice(1).map((n, i) => n - s[i]);
const constStep = (s: Row): boolean => diffs(s).every((d, _, all) => d === all[0]);
const altTwoStep = (s: Row): boolean => diffs(s).every((d, i, all) => d === all[i % 2]);
const secondDiff = (s: Row): boolean => constStep(diffs(s));
const interleaved = (s: Row): boolean =>
    constStep(s.filter((_, i) => i % 2 === 0)) && constStep(s.filter((_, i) => i % 2 === 1));
const RULES = { constStep, altTwoStep, secondDiff, interleaved } as const;
/** `x` continues the shown row under at least one rule of the catalog. */
const continues = (shown: Row, x: number): boolean => Object.values(RULES).some(rule => rule([...shown, x]));
/** Option indices the oracle accepts. */
const accepted = (shown: Row, options: readonly string[]): number[] =>
    options.flatMap((o, i) => (continues(shown, Number(o)) ? [i] : []));

const shownOf = (item: PrepItem): number[] => (item.stem.series ?? []).slice(0, -1).map(Number);
const keyOf = (item: PrepItem): number => Number(item.options[item.answerIndex]);
const LRI = '⁦', PDI = '⁩';

describe('rule oracle sanity (each rule sees its own pattern and nothing else)', () => {
    it('accepts the textbook rows and rejects a one-off change', () => {
        expect(constStep([2, 4, 6, 8])).toBe(true);
        expect(constStep([2, 4, 6, 9])).toBe(false);
        expect([altTwoStep([1, 4, 6, 9, 11]), constStep([1, 4, 6, 9, 11])]).toEqual([true, false]);
        expect([secondDiff([1, 2, 4, 7, 11]), constStep([1, 2, 4, 7, 11]), altTwoStep([1, 2, 4, 7, 11])]).toEqual([true, false, false]);
        const adr = [2, 20, 4, 18, 6, 16, 8];   // the ADR §6 example
        expect([interleaved(adr), constStep(adr), altTwoStep(adr), secondDiff(adr)]).toEqual([true, false, false, false]);
        expect([continues(adr, 14), continues(adr, 15), continues(adr, 10)]).toEqual([true, false, false]);
    });
});

describe('numberSeriesV2Item sweep (ADR §6)', () => {
    for (const d of [1, 2, 3] as const) {
        it(`d${d}: exactly one valid option (the key), in range, distinct, isolated explanation, uniform answerIndex`, () => {
            const max = SERIES_MAX[d];
            const counts = [0, 0, 0, 0];
            const problems: string[] = [];
            for (let seed = 1; seed <= SEEDS; seed++) {
                const item = numberSeriesV2Item(seed, d);
                const say = (ok: boolean, why: string) => { if (!ok && problems.length < 20) problems.push(`${item.id}: ${why}`); };
                const series = item.stem.series ?? [];
                const shown = shownOf(item), key = keyOf(item), full = [...shown, key];
                say(item.id === `quant-series:${d}:${seed}` && item.kind === 'math-sequence' && item.section === 'quant'
                    && item.skill === 'number-pattern' && item.source === 'procedural' && item.difficulty === d, 'metadata');
                say(series.at(-1) === '?' && series.filter(t => t === '?').length === 1, 'series does not end in one "?"');
                say(shown.length === (d === 1 ? 5 : 7), `shows ${shown.length} terms`);
                say([...series.slice(0, -1), ...item.options].every(t => /^\d+$/.test(t) && Number(t) <= max), `term or option outside 0..${max}`);
                say(item.options.length === 4 && new Set(item.options).size === 4, 'options are not 4 distinct numbers');
                const hits = accepted(shown, item.options);
                say(hits.length === 1 && hits[0] === item.answerIndex, `oracle accepts options ${hits.join(',')}, key at ${item.answerIndex}`);
                const completions = Array.from({ length: max + 1 }, (_, x) => x).filter(x => continues(shown, x));
                say(completions.length === 1 && completions[0] === key, `completions in 0..${max}: ${completions.join(',')}`);
                say(d === 1 ? constStep(full) : interleaved(full) && !constStep(full) && !altTwoStep(full) && !secondDiff(full),
                    'row is not the rule of its difficulty');
                say(stripNiqqud(item.stem.textNiqqud ?? '') === item.stem.text, 'textNiqqud does not strip back to text');
                say(item.explanation.includes(`${LRI}${key}${PDI}`), 'explanation does not name the key in an LTR isolate');
                say(!/\d/.test(item.explanation.replace(/⁦[^⁩]*⁩/g, '')), 'explanation has a number outside ltr()');
                counts[item.answerIndex]++;
            }
            expect(problems).toEqual([]);
            const expected = SEEDS / 4;
            const chi2 = counts.reduce((acc, c) => acc + (c - expected) ** 2 / expected, 0);
            expect(chi2, `answerIndex counts ${counts.join(', ')}`).toBeLessThan(11.34);
        });
    }

    it('distractors: never a shown term, never key - 1 and key + 1 together, key rank under 50% (d1 up / down, d2, d3)', () => {
        const ranks: Record<string, number[]> = { 'd1 up': [0, 0, 0, 0], 'd1 down': [0, 0, 0, 0], d2: [0, 0, 0, 0], d3: [0, 0, 0, 0] };
        const problems: string[] = [];
        for (const d of [1, 2, 3] as const) {
            for (let seed = 1; seed <= SEEDS; seed++) {
                const item = numberSeriesV2Item(seed, d);
                const shown = shownOf(item), key = keyOf(item), opts = item.options.map(Number);
                const wrong = opts.filter(o => o !== key);
                if (wrong.some(o => shown.includes(o)) && problems.length < 20) problems.push(`${item.id}: distractor repeats a shown term`);
                if (opts.includes(key - 1) && opts.includes(key + 1) && problems.length < 20) problems.push(`${item.id}: key ± 1 both offered`);
                const group = d === 1 ? (shown[1] > shown[0] ? 'd1 up' : 'd1 down') : `d${d}`;
                ranks[group][opts.filter(o => o < key).length]++;
            }
        }
        expect(problems).toEqual([]);
        // |d| = 1 skews the key to an end rank (key - d.. are shown, so the near options all lie past the key),
        // yet over all of d1 up and all of d1 down no rank reaches half the items
        for (const [group, counts] of Object.entries(ranks)) {
            const total = counts.reduce((a, b) => a + b, 0);
            expect(Math.max(...counts) / total, `${group} key rank counts ${counts.join(', ')}`).toBeLessThan(0.5);
        }
    });

    it('the math-sequence oracle skips a quant v2 row via its section guard instead of crashing', () => {
        expect(oracle(numberSeriesV2Item(5, 2))).toBeNull();
    });

    it('the equal-neighbour redraw stops after 500 draws instead of looping forever', () => {
        // rng() = 0.1 always draws dA 2, dB 3, a 9.., b 9..: shown [9, 9, ...] has equal neighbours every time
        let calls = 0;
        const built = buildInterleaved(() => { calls++; return 0.1; }, 2);
        expect(built.shown.slice(0, 2)).toEqual([9, 9]);
        expect(built.key).toBe(18);
        expect(calls).toBe(500 * 5 + 3);   // 500 draws × 5 rng calls, then the 3 distractor signs
    });

    it('is not vacuous: a second valid continuation in a distractor slot is rejected', () => {
        for (const d of [1, 2, 3] as const) {
            const item = numberSeriesV2Item(11, d);
            const shown = shownOf(item);
            // the next term, derived independently: one row step (d1) or the even-position series' step (d2/d3)
            const next = d === 1 ? shown[4] + (shown[4] - shown[3]) : shown[5] + (shown[5] - shown[3]);
            expect(next).toBe(keyOf(item));
            const slot = (item.answerIndex + 1) % 4;
            const doubled = item.options.map((o, i) => (i === slot ? String(next) : o));
            expect(accepted(shown, doubled)).toEqual([item.answerIndex, slot].sort((a, b) => a - b));
            expect(accepted(shown, doubled)).not.toHaveLength(1);
            expect(new Set(doubled).size).toBeLessThan(4);
        }
    });
});

describe('buildQuant series slots and the repetition guard (ADR §2, §4)', () => {
    it('slots 0 and 5 are v2 series with stem.series; every d2+ series is interleaved', () => {
        for (let s = 1; s <= 6; s++) {
            const ten = buildQuant(mulberry32(s), 10, noSeen);
            for (const i of [0, 5]) {
                expect(ten[i].id.startsWith('quant-series:'), ten[i].id).toBe(true);
                expect(ten[i].stem.series?.at(-1)).toBe('?');
                expect(ten[i].stem.equation).toBeUndefined();
            }
            const inter = ten.filter(it => it.stem.series && it.difficulty >= 2);
            expect(inter.length).toBeGreaterThanOrEqual(1);
            for (const it of inter) {
                expect(it.stem.series).toHaveLength(8);
                expect(interleaved([...shownOf(it), keyOf(it)])).toBe(true);
            }
        }
    });

    it('itemNumbers and stemKey read stem.series', () => {
        const item = numberSeriesV2Item(5, 2);
        const nums = itemNumbers(item);
        for (const t of shownOf(item)) expect(nums).toContain(t);
        expect(nums).toContain(keyOf(item));
        expect(stemKey(item)).toBe((item.stem.series ?? []).join('|'));
        // same text and options, another series: a distinct question to the guard
        const other = numberSeriesV2Item(6, 2);
        const twin: PrepItem = { ...item, stem: { ...item.stem, series: other.stem.series } };
        expect(stemKey(twin)).not.toBe(stemKey(item));
    });

    it('the parent mistake view and read-aloud carry the series terms, "?" spoken as כמה', () => {
        const item = numberSeriesV2Item(5, 2);
        const shown = shownOf(item).map(String);
        expect(questionText(item)).toBe([...shown, '?'].join(', '));
        const lines = buildReadAloudText(item.stem, item.options, false).split('\n');
        // one line with every shown term in order, then the asked one
        expect(lines).toContain([...shown, 'כמה'].join(', '));
    });
});

describe('series row (RTL, ADR §4)', () => {
    it('pins dir="rtl" on the row: t0 first in the DOM (rightmost), "?" last, every term an LTR isolate', () => {
        // a d3 row with a 3-digit term, so the LTR isolation of "1xx" matters
        const item = Array.from({ length: 200 }, (_, s) => numberSeriesV2Item(s + 1, 3)).find(it => shownOf(it).some(n => n >= 100));
        expect(item).toBeDefined();
        const stem: PrepStem = item?.stem ?? {};
        const series = stem.series ?? [];
        render(<div dir="ltr"><ItemStem stem={stem} /></div>);
        const row = screen.getByTestId('prep-series');
        expect(row.getAttribute('dir')).toBe('rtl');
        const chips = Array.from(row.children);
        expect(chips).toHaveLength(series.length);
        expect(chips.slice(0, -1).map(c => c.textContent)).toEqual(series.slice(0, -1));
        // '?' is drawn but hidden from screen readers, which read the visually hidden "סימן שאלה" instead
        const ask = chips.at(-1);
        expect(ask?.querySelector('[aria-hidden="true"]')?.textContent).toBe('?');
        expect(ask?.querySelector('.sr-only')?.textContent).toBe('סימן שאלה');
        for (const c of chips) {
            expect(c.getAttribute('dir')).toBe('ltr');
            expect(c.classList.contains('unicode-bidi-isolate')).toBe(true);
        }
    });
});

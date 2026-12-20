import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { render, screen } from '@testing-library/react';
import { FigureBoardView } from '../components/PrepFigure';
import { figuralItem } from '../engine/figuralBuild';
import { evalSeriesV2 } from '../engine/figureSeriesOracle';
import { canon, label, type Figure } from '../engine/figures';
import { stripNiqqud } from '../engine/niqqud';
import type { Difficulty, PrepItem } from '../types';

/**
 * Series v2 (ADR 2026-12-gifted-prep-stage-b §5): 10,000 seeds × 3 difficulties through the real item wrapper,
 * every item checked by the independent oracle (figureSeriesOracle.ts), never by what the generator says it did.
 */

const SEEDS = Number(process.env.PREP_SWEEP ?? 10_000);
const DIFFS: Difficulty[] = [1, 2, 3];
const CHI2_3DF_P01 = 11.34;
const item = (seed: number, d: Difficulty) => figuralItem(seed, d, 'series');
const ATTRS = ['shape', 'color', 'fill', 'size', 'rot', 'marks', 'count'] as const;
type Attr = typeof ATTRS[number];
const attrValue = (f: Figure, a: Attr) => (a === 'marks' ? (canon(f).marks ?? []).join('+') : String(canon(f)[a] ?? ''));
/** How the options split on one attribute, e.g. "2:2" (balanced), "4" (all the same) or "3:1" (a majority). */
const split = (figs: readonly Figure[], a: Attr) => {
    const n = new Map<string, number>();
    for (const f of figs) n.set(attrValue(f, a), (n.get(attrValue(f, a)) ?? 0) + 1);
    return [...n.values()].sort((x, y) => y - x).join(':');
};

function problems(built: PrepItem): string[] {
    const out: string[] = [];
    const say = (good: boolean, msg: string) => { if (!good) out.push(`${built.id}: ${msg} | ${built.explanation}`); };
    const board = built.stem.figures;
    const figs = built.optionFigures;
    if (!board || board.layout !== 'row' || !figs) return [`${built.id}: not a row item`];
    const n = board.cells.length;
    // 4 shown cells + "?": a 5-cell row never wraps at 375 px
    say(n === 5 && board.cells.indexOf(null) === 4 && board.cells.filter(c => c === null).length === 1, '4 shown cells, then one "?"');
    say(built.section === 'figural' && built.skill === 'figure-series' && built.kind === 'math-picture', 'section / skill / kind');
    const verdict = evalSeriesV2(board, figs);
    say(JSON.stringify(verdict.defensible) === JSON.stringify([built.answerIndex]), `defensible ${JSON.stringify(verdict.defensible)} vs key ${built.answerIndex}`);
    say(verdict.completions === 1, `the row allows ${verdict.completions} completions`);
    // balanced 2×2: two distractors break one rule, one breaks two, and no attribute gives the key away by majority
    say(JSON.stringify([...verdict.brokenCounts].sort((a, b) => a - b)) === '[0,1,1,2]', `broken rules per option ${JSON.stringify(verdict.brokenCounts)}`);
    say(ATTRS.every(a => ['4', '2:2'].includes(split(figs, a))), `option splits ${ATTRS.map(a => `${a} ${split(figs, a)}`).join(', ')}`);
    say(new Set(figs.map(f => JSON.stringify(canon(f)))).size === 4 && new Set(built.options).size === 4, 'two options look the same');
    say(built.options.every((o, i) => o === label(figs[i])), 'option text is the figure label');
    // size 3 fills the whole cell and would cover the frame dots
    say([...board.cells, ...figs].every(f => !f || f.size !== 3 || !f.marks?.length), 'size 3 and marks never mix');
    say(!/=/.test(built.explanation) && !/יורדת/.test(built.explanation) && built.explanation.includes(label(figs[built.answerIndex])),
        'explanation names the answer, no "=", no "יורדת"');
    say(stripNiqqud(built.stem.textNiqqud ?? '') === built.stem.text, 'niqqud twin');
    return out;
}

/** The key-filled row. */
const full = (built: PrepItem): Figure[] => (built.stem.figures?.cells ?? []).map(c => c ?? built.optionFigures![built.answerIndex]);
const varies = (g: readonly Figure[], a: Attr) => new Set(g.map(f => attrValue(f, a))).size > 1;

const FAMILIES = ['size2', 'fill2', 'color2', 'rot90', 'rot270', 'rot180', 'marks'] as const;
type Family = typeof FAMILIES[number];
/** The oracle's own rule name that shows each family (not the generator's). */
const ORACLE_RULE: Readonly<Record<Family, string>> = {
    size2: 'size:Cycle2', fill2: 'fill:Cycle2', color2: 'color:Cycle2',
    rot90: 'rot:RotStep90', rot270: 'rot:RotStep270', rot180: 'rot:RotStep180', marks: 'marks:MarksStep',
};
/** Steps until the attribute repeats (marks: 4 steps from empty to full, or back). */
const PERIOD: Readonly<Record<Family, number>> = { size2: 2, fill2: 2, color2: 2, rot90: 4, rot270: 4, rot180: 2, marks: 4 };
const families = (built: PrepItem): Family[] => {
    const { active } = evalSeriesV2(built.stem.figures!, built.optionFigures!);
    return FAMILIES.filter(f => active.includes(ORACLE_RULE[f]));
};
const WANT: Readonly<Record<Difficulty, readonly string[]>> = {
    1: ['size2', 'fill2', 'rot90', 'rot270', 'rot180', 'marks'],
    2: ['size2+fill2', 'size2+color2', 'fill2+color2', 'color2+rot180', 'rot90+marks', 'rot270+marks'],
    3: ['size2+rot90', 'size2+rot270', 'fill2+rot90', 'fill2+rot270', 'color2+rot90', 'color2+rot270', 'fill2+marks', 'color2+marks'],
};

describe('figural series v2: 10k-seed oracle sweep', () => {
    it.each(DIFFS)('d%i: one defensible option (the key), distinct options, balanced 2×2 distractors, fast', d => {
        for (let seed = 1; seed <= 50; seed++) item(seed, d); // warm up the JIT before timing
        const found: string[] = [];
        const pos = [0, 0, 0, 0];
        const times: number[] = [];
        for (let seed = 1; seed <= SEEDS; seed++) {
            const t0 = performance.now();
            const built = item(seed, d);
            times.push(performance.now() - t0);
            pos[built.answerIndex]++;
            if (found.length < 5) found.push(...problems(built));
        }
        expect(found).toEqual([]);
        const expected = SEEDS / 4;
        const chi2 = pos.reduce((s, n) => s + (n - expected) ** 2 / expected, 0);
        const mean = times.reduce((s, t) => s + t, 0) / SEEDS;
        times.sort((a, b) => a - b);
        const p999 = times[Math.min(SEEDS - 1, Math.floor(SEEDS * 0.999))];
        console.info(`[series v2 d${d}] ${SEEDS} items: mean ${mean.toFixed(4)} ms, p99.9 ${p999.toFixed(3)} ms, max ${times[SEEDS - 1].toFixed(3)} ms, answer slots ${pos.join('/')}, chi2 ${chi2.toFixed(2)}`);
        expect(chi2).toBeLessThan(CHI2_3DF_P01);
        expect(mean).toBeLessThan(1);
        if (SEEDS >= 1000) expect(p999).toBeLessThan(5);
    });

    it.each(DIFFS)('d%i: keeps the difficulty contract and reaches its rule families', d => {
        const seen = new Set<string>();
        for (let seed = 1; seed <= 3000; seed++) {
            const built = item(seed, d);
            const g = full(built);
            const changing = ATTRS.filter(a => varies(g, a));
            const fams = families(built);
            const periods = new Set(fams.map(f => PERIOD[f]));
            seen.add(fams.join('+'));
            const msg = `${built.id} ${changing.join('+')} ${fams.join('+')}`;
            // every changing attribute is one of the series families, seen by the oracle
            expect(fams, msg).toHaveLength(changing.length);
            if (d === 1) expect(changing, msg).toHaveLength(1);
            // d2: two rules with the same period; d3: exactly two rules with different periods (never three at once)
            if (d === 2) expect([changing.length, periods.size], msg).toEqual([2, 1]);
            if (d === 3) expect(changing.length === 2 && periods.size === 2, msg).toBe(true);
            // marks never with size2: size 3 would cover the frame dots
            expect(fams.includes('marks') && fams.includes('size2'), msg).toBe(false);
            // every row, marks included (4 steps from empty to full, or back): 4 shown cells and the "?"
            expect(g, msg).toHaveLength(5);
        }
        for (const combo of WANT[d]) expect(seen.has(combo), `d${d} reaches ${combo}`).toBe(true);
    });

    it('the oracle is not vacuous: two broken rules, a duplicate key, a short period-3 prefix, 0 or 2 "?" cells', () => {
        const built = item(3, 2);
        const key = built.optionFigures![built.answerIndex];
        const twice: Figure = { ...key, count: 2, fill: key.fill === 'outline' ? 'striped' : 'outline' };
        const v = evalSeriesV2(built.stem.figures!, [key, twice, key]);
        expect(v.brokenCounts).toEqual([0, 2, 0]);
        expect(v.defensible).toEqual([0, 2]);
        expect(() => evalSeriesV2({ layout: 'row', cells: full(built) }, [key])).toThrow('exactly one missing cell');
        const twoGaps = [...full(built).slice(0, -2), null, null];
        expect(() => evalSeriesV2({ layout: 'row', cells: twoGaps }, [key])).toThrow('exactly one missing cell');
        // a period-3 guess needs one full repeat: [A, B, C, ?] leaves the fill open, [A, B, C, A, ?] pins it
        const base: Figure = { shape: 'circle', color: 'red', size: 2, rot: 0, count: 1 };
        const [a, b, c] = (['solid', 'outline', 'striped'] as const).map(fill => ({ ...base, fill }));
        expect(evalSeriesV2({ layout: 'row', cells: [a, b, c, null] }, [a]).completions).toBeGreaterThan(1);
        const pinned = evalSeriesV2({ layout: 'row', cells: [a, b, c, a, null] }, [b, c]);
        expect([pinned.completions, pinned.defensible]).toEqual([1, [0]]);
    });

    it('draws the row dir="rtl": cell 0 first in the DOM (rightmost), "?" last (leftmost), a hidden ← between cells', () => {
        const board = item(5, 1).stem.figures!;
        render(createElement('div', { dir: 'ltr' }, createElement(FigureBoardView, { board })));
        const row = screen.getByTestId('prep-figures');
        expect(row.getAttribute('dir')).toBe('rtl');
        expect(row.dataset.layout).toBe('row');
        expect(row.className).toContain('flex-nowrap');
        expect(row.querySelectorAll('svg.lucide-arrow-left[aria-hidden="true"]')).toHaveLength(board.cells.length - 1);
        const names = [...row.querySelectorAll('[role="img"]')].map(c => c.getAttribute('aria-label'));
        expect(names).toEqual(board.cells.map(c => (c ? label(c) : 'סימן שאלה')));
        expect(names[0]).toBe(label(board.cells[0]!));
        expect(names[names.length - 1]).toBe('סימן שאלה');
    });

    it('uses ids and stems like the other figural families, and says a dot disappears (נעלמת), not goes down', () => {
        const built = item(42, 2);
        expect([built.id, built.source, built.seed, built.optionFigures?.length]).toEqual(['figural-series:2:42', 'procedural', 42, 4]);
        expect(built).toEqual(item(42, 2));
        const d1 = Array.from({ length: 300 }, (_, s) => item(s + 1, 1));
        const gone = d1.find(x => x.explanation.includes('נעלמת בכל צעד נקודה'));
        const added = d1.find(x => x.explanation.includes('נוספת בכל צעד נקודה'));
        expect(gone?.explanation).toBeDefined(); expect(added?.explanation).toBeDefined();
        expect(gone?.explanation).not.toMatch(/יורדת/);
    });
});

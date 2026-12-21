import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { render, screen } from '@testing-library/react';
import { FigureBoardView, PrepFigure } from '../components/PrepFigure';
import { figuralItem } from '../engine/figuralBuild';
import { evalMatrixV2 } from '../engine/figureGridOracle';
import { canon, label, type Figure } from '../engine/figures';
import { stripNiqqud } from '../engine/niqqud';
import type { Difficulty, PrepItem } from '../types';

/**
 * Matrices v2 (ADR 2026-12-gifted-prep-stage-b §5): 10,000 seeds × 3 difficulties through the real item wrapper,
 * every item checked by the independent oracle (figureGridOracle.ts), never by what the generator says it did.
 */

const SEEDS = Number(process.env.PREP_SWEEP ?? 10_000);
const DIFFS: Difficulty[] = [1, 2, 3];
const CHI2_3DF_P01 = 11.34;
const item = (seed: number, d: Difficulty) => figuralItem(seed, d, 'matrix');
const ATTRS = ['shape', 'color', 'count', 'marks', 'fill', 'size'] as const;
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
    if (!board || board.layout !== 'grid' || !figs) return [`${built.id}: not a grid item`];
    say(board.cells.length === 9 && board.cells.filter(c => c === null).length === 1, 'board is 9 cells with one "?"');
    say(built.section === 'figural' && built.skill === 'figure-matrix' && built.kind === 'math-picture', 'section / skill / kind');
    const verdict = evalMatrixV2(board, figs);
    say(JSON.stringify(verdict.defensible) === JSON.stringify([built.answerIndex]), `defensible ${JSON.stringify(verdict.defensible)} vs key ${built.answerIndex}`);
    say(verdict.completions === 1, `the grid allows ${verdict.completions} completions`);
    // balanced 2×2: two distractors break one rule, one breaks two, and no attribute gives the key away by majority
    say(JSON.stringify([...verdict.brokenCounts].sort((a, b) => a - b)) === '[0,1,1,2]', `broken rules per option ${JSON.stringify(verdict.brokenCounts)}`);
    say(ATTRS.every(a => ['4', '2:2'].includes(split(figs, a))), `option splits ${ATTRS.map(a => `${a} ${split(figs, a)}`).join(', ')}`);
    say(new Set(figs.map(f => JSON.stringify(canon(f)))).size === 4 && new Set(built.options).size === 4, 'two options look the same');
    say(built.options.every((o, i) => o === label(figs[i])), 'option text is the figure label');
    // marks are drawn on every copy, so a figure never has both several copies and dots
    say([...board.cells, ...figs].every(f => !f || f.count === 1 || !f.marks?.length), 'count and marks never mix');
    say(!/=/.test(built.explanation) && built.explanation.includes(label(figs[built.answerIndex])), 'explanation names the answer, no "="');
    say(stripNiqqud(built.stem.textNiqqud ?? '') === built.stem.text, 'niqqud twin');
    return out;
}

/** The key-filled grid. */
const full = (built: PrepItem): Figure[] => (built.stem.figures?.cells ?? []).map(c => c ?? built.optionFigures![built.answerIndex]);
const varies = (g: readonly Figure[], a: Attr) => new Set(g.map(f => attrValue(f, a))).size > 1;
const rowsVary = (g: readonly Figure[], a: Attr) => [0, 3, 6].every(r => new Set([0, 1, 2].map(c => attrValue(g[r + c], a))).size > 1);
const colsVary = (g: readonly Figure[], a: Attr) => [0, 1, 2].every(c => new Set([0, 3, 6].map(r => attrValue(g[r + c], a))).size > 1);

/** Which v2 rule families the oracle sees in this grid (its own rule names, not the generator's). */
function families(built: PrepItem): string[] {
    const { active } = evalMatrixV2(built.stem.figures!, built.optionFigures!);
    const has = (r: string) => active.includes(r);
    const out: string[] = [];
    if (has('count:rowStep+1') || has('count:rowStep-1')) out.push('count');
    if (has('marks:rowMarks') && !has('marks:rowConst')) out.push('marks');
    if (has('marks:rowUnion') && !has('marks:rowConst')) out.push('union');
    for (const a of ['shape', 'color']) {
        // by row: one value per row, a different one in each row (so every column holds all three)
        if (has(`${a}:rowConst`) && has(`${a}:colPerm`)) out.push(`${a}-row`);
        if (has(`${a}:colConst`) && has(`${a}:rowPerm`)) out.push(`${a}-col`);
        if (has(`${a}:rowPerm`) && has(`${a}:colPerm`) && !has(`${a}:rowConst`) && !has(`${a}:colConst`)) out.push(`latin-${a}`);
    }
    return out;
}

describe('figural matrices v2: 10k-seed oracle sweep', () => {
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
        console.info(`[matrix v2 d${d}] ${SEEDS} items: mean ${mean.toFixed(4)} ms, p99.9 ${p999.toFixed(3)} ms, max ${times[SEEDS - 1].toFixed(3)} ms, answer slots ${pos.join('/')}, chi2 ${chi2.toFixed(2)}`);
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
            fams.forEach(f => seen.add(f));
            const msg = `${built.id} ${changing.join('+')} ${fams.join('+')}`;
            if (fams.includes('marks')) expect(new Set([0, 3, 6].map(i => attrValue(g[i], 'marks'))).size, `${msg}: rows share one base`).toBe(1);
            if (d === 1) {
                expect(changing, msg).toHaveLength(1);
                expect(built.stem.figures!.cells[8], msg).toBeNull();
            } else {
                expect(changing, msg).toHaveLength(2);
            }
            if (d === 2) {
                // one rule changes along each row, the other only from row to row (down the columns)
                expect(changing.some(a => rowsVary(g, a)) && changing.some(a => !rowsVary(g, a) && colsVary(g, a)), msg).toBe(true);
            }
            if (d === 3) {
                expect(fams.some(f => f.startsWith('latin-')), msg).toBe(true);
                expect(changing.every(a => rowsVary(g, a)), msg).toBe(true);
            }
        }
        const want = d === 1 ? ['count', 'marks', 'union', 'shape-row', 'color-col']
            : d === 2 ? ['count', 'marks', 'union', 'color-col', 'shape-col'] : ['count', 'marks', 'union', 'latin-color', 'latin-shape'];
        for (const f of want) expect(seen.has(f), `d${d} reaches ${f}`).toBe(true);
    });

    it('the oracle is not vacuous: it counts two broken rules, a second fit, and an unpinned union cell', () => {
        const built = item(3, 2);
        const key = built.optionFigures![built.answerIndex];
        const twice: Figure = { ...key, fill: key.fill === 'outline' ? 'striped' : 'outline', size: key.size === 1 ? 3 : 1 };
        const v = evalMatrixV2(built.stem.figures!, [key, twice, key]);
        expect(v.brokenCounts).toEqual([0, 2, 0]);
        expect(v.defensible).toEqual([0, 2]);
        expect(() => evalMatrixV2({ layout: 'grid', cells: full(built) }, [key])).toThrow('no missing cell');
        // union pins only the leftmost cell: hide a rightmost cell instead and the grid no longer has one answer
        const u = Array.from({ length: 500 }, (_, s) => item(s + 1, 1)).find(x => families(x).includes('union'))!;
        const cells = full(u).map((f, i) => (i === 6 ? null : f));
        expect(evalMatrixV2({ layout: 'grid', cells }, [full(u)[6]]).completions).toBeGreaterThan(1);
    });

    it('pins dir="rtl" on the grid and the series row, cell 0 first in the DOM (rightmost)', () => {
        const board = item(5, 3).stem.figures!;
        const { unmount } = render(createElement('div', { dir: 'ltr' }, createElement(FigureBoardView, { board })));
        const grid = screen.getByTestId('prep-figures');
        expect(grid.getAttribute('dir')).toBe('rtl');
        expect(grid.dataset.layout).toBe('grid');
        const names = [...grid.children].map(c => c.firstElementChild?.getAttribute('aria-label'));
        expect(names).toEqual(board.cells.map(c => (c ? label(c) : 'סימן שאלה')));
        unmount();
        const row = { layout: 'row' as const, cells: [board.cells.find(c => c !== null)!, null] };
        render(createElement(FigureBoardView, { board: row }));
        expect(screen.getByTestId('prep-figures').getAttribute('dir')).toBe('rtl');
        expect(screen.getByTestId('prep-figures').dataset.layout).toBe('row');
    });

    it('draws outline, striped (own pattern per glyph) and the marks on their physical sides', () => {
        const base: Figure = { shape: 'square', color: 'blue', size: 2, rot: 0, count: 1 };
        const outline = render(createElement(PrepFigure, { fig: { ...base, color: 'yellow', fill: 'outline' } })).container;
        const ring = (p: Element) => ['stroke', 'stroke-width', 'fill', 'vector-effect'].map(a => p.getAttribute(a) ?? '-').join(' '); // yellow: on a dark ring
        expect([...outline.querySelectorAll('svg g path')].map(ring)).toEqual(['#1e293b 5.2 none non-scaling-stroke', '#eab308 3 none non-scaling-stroke']);
        expect([...render(createElement(PrepFigure, { fig: { ...base, color: 'red', fill: 'outline' } })).container.querySelectorAll('svg g, svg g path')].map(ring)).toEqual(['#be123c 3.5 none -', '- - - non-scaling-stroke']);
        const striped = render(createElement(PrepFigure, { fig: { ...base, count: 2, fill: 'striped' } })).container;
        const pat = striped.querySelector('pattern')!; expect(pat.getAttribute('width')).toBe('8'); expect(pat.getAttribute('height')).toBe('8');
        expect(pat.querySelectorAll('rect')[1]?.getAttribute('width')).toBe('4');
        const patterns = [...striped.querySelectorAll('pattern')].map(p => p.id);
        expect(patterns).toHaveLength(2); expect(new Set(patterns).size).toBe(2);
        expect([...striped.querySelectorAll('svg > g')].map(g => g.getAttribute('fill'))).toEqual(patterns.map(id => `url(#${id})`));
        const solid = render(createElement(PrepFigure, { fig: base })).container;
        expect(solid.querySelector('pattern')).toBeNull();
        expect(solid.querySelectorAll('[data-mark]')).toHaveLength(0);
        const marked = render(createElement(PrepFigure, { fig: { ...base, marks: ['left', 'top'] } })).container;
        const dots = [...marked.querySelectorAll('circle[data-mark]')];
        expect(marked.querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 40 40');
        expect(marked.querySelector('svg')?.getAttribute('class')).toContain('overflow-visible');
        expect(marked.querySelector('svg > g')?.getAttribute('transform'), 'marks never resize the shape').toBe(solid.querySelector('svg > g')?.getAttribute('transform'));
        expect(dots.map(d => d.getAttribute('data-mark'))).toEqual(['top', 'left']);
        expect(dots.map(d => d.getAttribute('r'))).toEqual(['4.2', '4.2']);
        const at = (side: string) => dots.find(d => d.getAttribute('data-mark') === side)!;
        expect(Number(at('top').getAttribute('cy'))).toBeLessThan(10);
        expect(Number(at('left').getAttribute('cx'))).toBeLessThan(10);
        expect(marked.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe(label({ ...base, marks: ['top', 'left'] }));
    });

    it('uses ids, stems and drawn options like the other figural families', () => {
        const built = item(42, 2);
        expect([built.id, built.source, built.seed, built.optionFigures?.length]).toEqual(['figural-matrix:2:42', 'procedural', 42, 4]);
        expect(built).toEqual(item(42, 2));
        // a removing-marks item says the dot disappears (נעלמת), not that it goes down (יורדת)
        const gone = Array.from({ length: 200 }, (_, s) => item(s + 1, 1)).find(x => x.explanation.includes('נעלמת'));
        expect(gone?.explanation).toMatch(/נעלמת/); expect(gone?.explanation).not.toMatch(/יורדת/);
        for (const family of ['odd', 'analogy'] as const) {
            const other = figuralItem(7, 3, family);
            expect([other.id, other.skill, other.section, other.options[other.answerIndex]]).toEqual([`figural-${family}:3:7`, `figure-${family}`, 'figural', label(other.optionFigures![other.answerIndex])]);
        }
    });
});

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
const val = (f: Figure, a: typeof ATTRS[number]) => (a === 'marks' ? (canon(f).marks ?? []).join('+') : String(canon(f)[a] ?? ''));

function problems(it: PrepItem): string[] {
    const out: string[] = [];
    const say = (good: boolean, msg: string) => { if (!good) out.push(`${it.id}: ${msg} | ${it.explanation}`); };
    const board = it.stem.figures;
    const figs = it.optionFigures;
    if (!board || board.layout !== 'grid' || !figs) return [`${it.id}: not a grid item`];
    say(board.cells.length === 9 && board.cells.filter(c => c === null).length === 1, 'board is 9 cells with one "?"');
    say(it.section === 'figural' && it.skill === 'figure-matrix' && it.kind === 'math-picture', 'section / skill / kind');
    const verdict = evalMatrixV2(board, figs);
    say(JSON.stringify(verdict.defensible) === JSON.stringify([it.answerIndex]), `defensible ${JSON.stringify(verdict.defensible)} vs key ${it.answerIndex}`);
    say(verdict.completions === 1, `the grid allows ${verdict.completions} completions`);
    say(verdict.brokenCounts.filter(n => n === 0).length === 1 && verdict.brokenCounts.filter(n => n === 1).length === 3,
        `broken rules per option ${JSON.stringify(verdict.brokenCounts)}`);
    say(new Set(figs.map(f => JSON.stringify(canon(f)))).size === 4 && new Set(it.options).size === 4, 'two options look the same');
    say(it.options.every((o, i) => o === label(figs[i])), 'option text is the figure label');
    // marks are drawn on every copy, so a figure never has both several copies and dots
    say([...board.cells, ...figs].every(f => !f || f.count === 1 || !f.marks?.length), 'count and marks never mix');
    say(!/=/.test(it.explanation) && it.explanation.includes(label(figs[it.answerIndex])), 'explanation names the answer, no "="');
    say(stripNiqqud(it.stem.textNiqqud ?? '') === it.stem.text, 'niqqud twin');
    return out;
}

/** The key-filled grid. */
const full = (it: PrepItem): Figure[] => (it.stem.figures?.cells ?? []).map(c => c ?? it.optionFigures![it.answerIndex]);
const varies = (g: readonly Figure[], a: typeof ATTRS[number]) => new Set(g.map(f => val(f, a))).size > 1;
const rowsVary = (g: readonly Figure[], a: typeof ATTRS[number]) => [0, 3, 6].every(r => new Set([0, 1, 2].map(c => val(g[r + c], a))).size > 1);
const colsVary = (g: readonly Figure[], a: typeof ATTRS[number]) => [0, 1, 2].every(c => new Set([0, 3, 6].map(r => val(g[r + c], a))).size > 1);

/** Which v2 rule families the oracle sees in this grid (its own rule names, not the generator's). */
function families(it: PrepItem): string[] {
    const { active } = evalMatrixV2(it.stem.figures!, it.optionFigures!);
    const has = (r: string) => active.includes(r);
    const out: string[] = [];
    if (has('count:rowStep+1') || has('count:rowStep-1')) out.push('count');
    if (has('marks:rowMarks') && !has('marks:rowConst')) out.push('marks');
    if (has('marks:rowUnion') && !has('marks:rowConst')) out.push('union');
    for (const a of ['shape', 'color']) {
        if (has(`${a}:rowPerm`) && has(`${a}:colPerm`) && !has(`${a}:rowConst`) && !has(`${a}:colConst`)) out.push(`latin-${a}`);
    }
    return out;
}

describe('figural matrices v2: 10k-seed oracle sweep', () => {
    it.each(DIFFS)('d%i: one defensible option (the key), distinct options, each distractor breaks exactly one rule, fast', d => {
        for (let seed = 1; seed <= 50; seed++) item(seed, d); // warm up the JIT before timing
        const found: string[] = [];
        const pos = [0, 0, 0, 0];
        let total = 0;
        let max = 0;
        for (let seed = 1; seed <= SEEDS; seed++) {
            const t0 = performance.now();
            const it = item(seed, d);
            const ms = performance.now() - t0;
            total += ms;
            max = Math.max(max, ms);
            pos[it.answerIndex]++;
            if (found.length < 5) found.push(...problems(it));
        }
        expect(found).toEqual([]);
        const expected = SEEDS / 4;
        const chi2 = pos.reduce((s, n) => s + (n - expected) ** 2 / expected, 0);
        console.info(`[matrix v2 d${d}] ${SEEDS} items: mean ${(total / SEEDS).toFixed(4)} ms, max ${max.toFixed(3)} ms, answer slots ${pos.join('/')}, chi2 ${chi2.toFixed(2)}`);
        expect(chi2).toBeLessThan(CHI2_3DF_P01);
        expect(total / SEEDS).toBeLessThan(1);
        expect(max).toBeLessThan(5);
    });

    it.each(DIFFS)('d%i: keeps the difficulty contract and reaches its rule families', d => {
        const seen = new Set<string>();
        for (let seed = 1; seed <= 3000; seed++) {
            const it = item(seed, d);
            const g = full(it);
            const changing = ATTRS.filter(a => varies(g, a));
            const fams = families(it);
            fams.forEach(f => seen.add(f));
            const msg = `${it.id} ${changing.join('+')} ${fams.join('+')}`;
            if (d === 1) {
                expect(changing, msg).toHaveLength(1);
                expect(it.stem.figures!.cells[8], msg).toBeNull();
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
        const want = d === 1 ? ['count', 'marks', 'union'] : d === 2 ? ['count', 'marks', 'union'] : ['count', 'marks', 'union', 'latin-color', 'latin-shape'];
        for (const f of want) expect(seen.has(f), `d${d} reaches ${f}`).toBe(true);
    });

    it('the oracle is not vacuous: it counts two broken rules, a second fit, and an unpinned union cell', () => {
        const it = item(3, 2);
        const key = it.optionFigures![it.answerIndex];
        const twice: Figure = { ...key, fill: key.fill === 'outline' ? 'striped' : 'outline', size: key.size === 1 ? 3 : 1 };
        const v = evalMatrixV2(it.stem.figures!, [key, twice, key]);
        expect(v.brokenCounts).toEqual([0, 2, 0]);
        expect(v.defensible).toEqual([0, 2]);
        // union pins only the leftmost cell: hide a rightmost cell instead and the grid no longer has one answer
        const u = Array.from({ length: 500 }, (_, s) => item(s + 1, 1)).find(x => families(x).includes('union'))!;
        const cells = full(u).map((f, i) => (i === 6 ? null : f));
        expect(evalMatrixV2({ layout: 'grid', cells }, [full(u)[6]]).completions).toBeGreaterThan(1);
    });

    it('pins dir="rtl" on the grid and the series row, cell 0 first in the DOM (rightmost)', () => {
        const it = item(5, 3);
        const board = it.stem.figures!;
        const { unmount } = render(createElement('div', { dir: 'ltr' }, createElement(FigureBoardView, { board })));
        const grid = screen.getByTestId('prep-figures');
        expect(grid.getAttribute('dir')).toBe('rtl');
        expect(grid.dataset.layout).toBe('grid');
        const names = [...grid.children].map(c => c.firstElementChild?.getAttribute('aria-label'));
        expect(names).toEqual(board.cells.map(c => (c ? label(c) : '?')));
        unmount();
        const row = { layout: 'row' as const, cells: [board.cells.find(c => c !== null)!, null] };
        render(createElement(FigureBoardView, { board: row }));
        expect(screen.getByTestId('prep-figures').getAttribute('dir')).toBe('rtl');
        expect(screen.getByTestId('prep-figures').dataset.layout).toBe('row');
    });

    it('draws outline, striped (own pattern per glyph) and the marks on their physical sides', () => {
        const base: Figure = { shape: 'square', color: 'blue', size: 2, rot: 0, count: 1 };
        const outline = render(createElement(PrepFigure, { fig: { ...base, fill: 'outline' } })).container;
        expect(outline.querySelector('svg g')?.getAttribute('fill')).toBe('none');
        const striped = render(createElement(PrepFigure, { fig: { ...base, count: 2, fill: 'striped' } })).container;
        const patterns = [...striped.querySelectorAll('pattern')].map(p => p.id);
        expect(patterns).toHaveLength(2);
        expect(new Set(patterns).size).toBe(2);
        expect([...striped.querySelectorAll('svg > g')].map(g => g.getAttribute('fill'))).toEqual(patterns.map(id => `url(#${id})`));
        const solid = render(createElement(PrepFigure, { fig: base })).container;
        expect(solid.querySelector('pattern')).toBeNull();
        expect(solid.querySelectorAll('[data-mark]')).toHaveLength(0);
        const marked = render(createElement(PrepFigure, { fig: { ...base, marks: ['left', 'top'] } })).container;
        const dots = [...marked.querySelectorAll('circle[data-mark]')];
        expect(dots.map(d => d.getAttribute('data-mark'))).toEqual(['top', 'left']);
        const at = (side: string) => dots.find(d => d.getAttribute('data-mark') === side)!;
        expect(Number(at('top').getAttribute('cy'))).toBeLessThan(10);
        expect(Number(at('left').getAttribute('cx'))).toBeLessThan(10);
        expect(marked.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe(label({ ...base, marks: ['top', 'left'] }));
    });

    it('uses ids, stems and drawn options like the other figural families', () => {
        const it = item(42, 2);
        expect(it.id).toBe('figural-matrix:2:42');
        expect(it.source).toBe('procedural');
        expect(it.seed).toBe(42);
        expect(it.optionFigures).toHaveLength(4);
        expect(it).toEqual(item(42, 2));
        for (const family of ['odd', 'analogy'] as const) {
            const other = figuralItem(7, 3, family);
            expect(other.id).toBe(`figural-${family}:3:7`);
            expect(other.skill).toBe(`figure-${family}`);
            expect(other.section).toBe('figural');
            expect(other.options[other.answerIndex]).toBe(label(other.optionFigures![other.answerIndex]));
        }
    });
});

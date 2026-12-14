import { canon, COLORS, FILLS, MARK_SIDES, SHAPES, type Figure, type FigureBoard } from './figures';

/**
 * Independent oracle for 3×3 figure matrices (ADR 2026-12-gifted-prep-stage-b §5). It does not know which rules the
 * generator (figureGrid2.ts) used: it tries a wider catalog on every attribute the child can see, in both directions,
 * and keeps a rule when some value of the "?" cell makes it hold on the whole grid. A rule is a predicate on the
 * full 3×3 grid of one attribute; "the attribute is constant" counts as a rule too, so invariants are checked.
 * Catalog: const, all-different with the same 3 values (Latin square when both rows and cols), step ±1 (count, size),
 * one mark added or removed per step, and union of marks (row: col 0 ∪ col 1 = col 2; col: row 0 ∪ row 1 = row 2).
 * Cells are compared after `canon`, so two cells that look the same are the same.
 */

type Attr = 'shape' | 'color' | 'fill' | 'size' | 'rot' | 'count' | 'marks';
type Line = readonly [number, number, number];
type Pred = (v: readonly number[], lines: readonly Line[]) => boolean;

const ROWS: readonly Line[] = [[0, 1, 2], [3, 4, 5], [6, 7, 8]];
const COLS: readonly Line[] = [[0, 3, 6], [1, 4, 7], [2, 5, 8]];
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** Every value an attribute can take, as a small number (rot carries the mirror bit: 0, 1, 90, 91, …). */
const DOMAIN: Readonly<Record<Attr, readonly number[]>> = {
    shape: SHAPES.map((_, i) => i), color: COLORS.map((_, i) => i), fill: FILLS.map((_, i) => i), size: [1, 2, 3],
    rot: [0, 90, 180, 270].flatMap(r => [r, r + 1]), count: range(1, 9), marks: range(0, 15),
};

function code(f: Figure, a: Attr): number {
    switch (a) {
        case 'shape': return SHAPES.indexOf(f.shape);
        case 'color': return COLORS.indexOf(f.color);
        case 'fill': return FILLS.indexOf(f.fill ?? 'solid');
        case 'size': return f.size;
        case 'rot': return f.rot + (f.flip ? 1 : 0);
        case 'count': return f.count;
        case 'marks': return (f.marks ?? []).reduce((m, s) => m | (1 << MARK_SIDES.indexOf(s)), 0);
    }
}

const pop = (x: number) => (x & 1) + ((x >> 1) & 1) + ((x >> 2) & 1) + ((x >> 3) & 1);
const tripleKey = (a: number, b: number, c: number) => {
    if (a === b || b === c || a === c) return -1;
    const [lo, mid, hi] = [Math.min(a, b, c), a + b + c - Math.min(a, b, c) - Math.max(a, b, c), Math.max(a, b, c)];
    return (lo * 1024 + mid) * 1024 + hi;
};

const constant: Pred = (v, L) => L.every(([a, b, c]) => v[a] === v[b] && v[b] === v[c]);
/** Each line holds 3 different values, and every line the same 3. */
const perm: Pred = (v, L) => {
    const k = tripleKey(v[L[0][0]], v[L[0][1]], v[L[0][2]]);
    return k >= 0 && L.every(([a, b, c]) => tripleKey(v[a], v[b], v[c]) === k);
};
const step = (d: number): Pred => (v, L) => L.every(([a, b, c]) => v[b] - v[a] === d && v[c] - v[b] === d);
/** Along each line one mark is added or removed per step, the same mark and the same way on every line. */
const marksStep: Pred = (v, L) => {
    for (let s = 0; s < 2; s++) {
        let want = -1;
        for (const line of L) {
            const [x, y] = [v[line[s]], v[line[s + 1]]];
            if (pop(x ^ y) !== 1) return false;
            const got = ((y & x) === x ? 16 : 32) | (x ^ y);
            if (want === -1) want = got;
            else if (want !== got) return false;
        }
    }
    return true;
};
const union: Pred = (v, L) => L.every(([a, b, c]) => v[c] === (v[a] | v[b]));

const CATALOG: readonly { readonly name: string; readonly attrs: readonly Attr[]; readonly pred: Pred }[] = [
    { name: 'Const', attrs: ['shape', 'color', 'fill', 'size', 'rot', 'count', 'marks'], pred: constant },
    { name: 'Perm', attrs: ['shape', 'color', 'fill', 'size', 'rot', 'count', 'marks'], pred: perm },
    { name: 'Step+1', attrs: ['size', 'count'], pred: step(1) },
    { name: 'Step-1', attrs: ['size', 'count'], pred: step(-1) },
    { name: 'Marks', attrs: ['marks'], pred: marksStep },
    { name: 'Union', attrs: ['marks'], pred: union },
];
const ATTRS: readonly Attr[] = ['shape', 'color', 'fill', 'size', 'rot', 'count', 'marks'];

export interface MatrixVerdict {
    /** Options that break no active rule (a sound item has exactly one: the key). */
    readonly defensible: number[];
    /** Per option, on how many attributes it breaks an active rule (key 0; balanced 2×2 option set: distractors 1, 1 and 2). */
    readonly brokenCounts: number[];
    /** How many full figures fit every active rule in the "?" cell (a sound grid has exactly 1). */
    readonly completions: number;
    /** Active rules as `attr:rowName` / `attr:colName`, e.g. `count:rowStep+1`, `marks:rowUnion`, `shape:colPerm`. */
    readonly active: string[];
}

export function evalMatrixV2(board: FigureBoard, options: readonly Figure[]): MatrixVerdict {
    const missing = board.cells.indexOf(null);
    if (missing < 0) throw new Error('Matrix board has no missing cell');
    const cells = board.cells.map(c => (c ? canon(c) : null));
    const opts = options.map(canon);
    const broken = opts.map(() => 0);
    const active: string[] = [];
    let completions = 1;
    for (const attr of ATTRS) {
        const v = cells.map(c => (c ? code(c, attr) : 0));
        const holds = (pred: Pred, lines: readonly Line[], x: number) => { v[missing] = x; return pred(v, lines); };
        const rules: { readonly pred: Pred; readonly lines: readonly Line[] }[] = [];
        for (const rule of CATALOG) {
            if (!rule.attrs.includes(attr)) continue;
            for (const [dir, lines] of [['row', ROWS], ['col', COLS]] as const) {
                if (!DOMAIN[attr].some(x => holds(rule.pred, lines, x))) continue;
                rules.push({ pred: rule.pred, lines });
                active.push(`${attr}:${dir}${rule.name}`);
            }
        }
        completions *= DOMAIN[attr].filter(x => rules.every(r => holds(r.pred, r.lines, x))).length;
        opts.forEach((o, i) => { if (rules.some(r => !holds(r.pred, r.lines, code(o, attr)))) broken[i]++; });
    }
    return { defensible: broken.flatMap((n, i) => (n === 0 ? [i] : [])), brokenCounts: broken, completions, active };
}

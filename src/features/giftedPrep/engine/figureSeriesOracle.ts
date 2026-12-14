import { canon, COLORS, FILLS, MARK_SIDES, SHAPES, type Figure, type FigureBoard } from './figures';

/**
 * Independent oracle for figure series (ADR 2026-12-gifted-prep-stage-b §5). It does not know which rules the generator
 * (figureSeries2.ts) used: it tries a wider catalog on every attribute the child can see, and keeps a rule when some
 * value of the "?" cell makes it hold on the whole row. A rule is a predicate on the full sequence of one attribute;
 * "the attribute is constant" counts as a rule too, so invariants are checked.
 * Catalog: const; cycles of period 2, 3 and 4 (the first p values all different, then repeating); a fixed turn
 * (90, 180 or 270 degrees clockwise per step); step ±1 (size, count); one mark added or removed per step, always
 * the same way (any side), and the same going round the frame (each changed side next to the previous one).
 * A cycle of period p is only admitted when the row shows one full repeat before the "?" (at least p + 1 known
 * cells), so [A, B, C, ?] does not pin the "?" by a period-3 guess alone.
 * Cells are compared after `canon`, so two cells that look the same are the same.
 */

type Attr = 'shape' | 'color' | 'fill' | 'size' | 'rot' | 'count' | 'marks';
type Pred = (v: readonly number[]) => boolean;

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const ATTRS: readonly Attr[] = ['shape', 'color', 'fill', 'size', 'rot', 'count', 'marks'];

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
/** Consecutive pairs [previous, next] along the row. */
const pairs = (v: readonly number[]) => v.slice(1).map((y, i) => [v[i], y] as const);

const constant: Pred = v => v.every(x => x === v[0]);
const cycle = (p: number): Pred => v =>
    v.length >= p + 2 && new Set(v.slice(0, p)).size === p && v.every((x, i) => x === v[i % p]);
/** The same mirror bit everywhere, and the turn from each cell to the next is `deg` clockwise. */
const turn = (deg: number): Pred => v => pairs(v).every(([x, y]) =>
    x % 2 === y % 2 && ((y - (y % 2)) - (x - (x % 2)) + 360) % 360 === deg);
const step = (d: number): Pred => v => pairs(v).every(([x, y]) => y - x === d);
/** Exactly one mark changes per step, and every step adds (or every step removes). */
const marksStep: Pred = v => {
    const adds = pairs(v).map(([x, y]) => (x & y) === x);
    return pairs(v).every(([x, y]) => pop(x ^ y) === 1) && adds.every(a => a === adds[0]);
};
/** marksStep, and each changed side is the next one round the frame from the last, always the same way. */
const marksRound: Pred = v => {
    if (v.length < 3 || !marksStep(v)) return false;
    const side = pairs(v).map(([x, y]) => 31 - Math.clz32(x ^ y));
    const way = (side[1] - side[0] + 4) % 4;
    return (way === 1 || way === 3) && side.every((s, i) => i === 0 || (s - side[i - 1] + 4) % 4 === way);
};

const CATALOG: readonly { readonly name: string; readonly attrs: readonly Attr[]; readonly pred: Pred }[] = [
    { name: 'Const', attrs: ATTRS, pred: constant },
    { name: 'Cycle2', attrs: ATTRS, pred: cycle(2) },
    { name: 'Cycle3', attrs: ATTRS, pred: cycle(3) },
    { name: 'Cycle4', attrs: ATTRS, pred: cycle(4) },
    { name: 'RotStep90', attrs: ['rot'], pred: turn(90) },
    { name: 'RotStep180', attrs: ['rot'], pred: turn(180) },
    { name: 'RotStep270', attrs: ['rot'], pred: turn(270) },
    { name: 'Step+1', attrs: ['size', 'count'], pred: step(1) },
    { name: 'Step-1', attrs: ['size', 'count'], pred: step(-1) },
    { name: 'MarksStep', attrs: ['marks'], pred: marksStep },
    { name: 'MarksRound', attrs: ['marks'], pred: marksRound },
];

export interface SeriesVerdict {
    /** Options that break no active rule (a sound item has exactly one: the key). */
    readonly defensible: number[];
    /** Per option, on how many attributes it breaks an active rule (key 0; balanced 2×2 option set: distractors 1, 1 and 2). */
    readonly brokenCounts: number[];
    /** How many full figures fit every active rule in the "?" cell (a sound series has exactly 1). */
    readonly completions: number;
    /** Active rules as `attr:RuleName`, e.g. `fill:Cycle3`, `rot:RotStep90`, `marks:MarksStep`, `color:Const`. */
    readonly active: string[];
}

export function evalSeriesV2(board: FigureBoard, options: readonly Figure[]): SeriesVerdict {
    if (board.cells.filter(c => c === null).length !== 1) throw new Error('Series board must have exactly one missing cell');
    const missing = board.cells.indexOf(null);
    const cells = board.cells.map(c => (c ? canon(c) : null));
    const opts = options.map(canon);
    const broken = opts.map(() => 0);
    const active: string[] = [];
    let completions = 1;
    for (const attr of ATTRS) {
        const v = cells.map(c => (c ? code(c, attr) : 0));
        const holds = (pred: Pred, x: number) => { v[missing] = x; return pred(v); };
        const rules = CATALOG.filter(r => r.attrs.includes(attr) && DOMAIN[attr].some(x => holds(r.pred, x)));
        active.push(...rules.map(r => `${attr}:${r.name}`));
        completions *= DOMAIN[attr].filter(x => rules.every(r => holds(r.pred, x))).length;
        opts.forEach((o, i) => { if (rules.some(r => !holds(r.pred, code(o, attr)))) broken[i]++; });
    }
    return { defensible: broken.flatMap((n, i) => (n === 0 ? [i] : [])), brokenCounts: broken, completions, active };
}

import type { Difficulty } from '../types';
import { COLORS, FILLS, MARK_SIDES, label, sideName, type FigColor, type FigFill, type Figure, type MarkSide, type Shape, type Size } from './figures';
import type { FigurePuzzle } from './figureSeries';
import { intBetween, pick, shuffled, type Rng } from './prng';

/**
 * 3×3 matrices v2 (ADR 2026-12-gifted-prep-stage-b §5; figureGrid.ts stays the Stage-A maker). Cells are in logical
 * order r0c0 … r2c2; the board is drawn dir="rtl", so c0 is the rightmost cell of a row. Rules:
 *  - count progression: 1, 2, 3 (or 3, 2, 1) along every row;
 *  - add / remove: one dot (mark) added, or removed, per step along every row, the same dot in every row;
 *  - union: the leftmost cell (c2) holds the dots of the two cells to its right together (c0 ∪ c1);
 *  - shape / colour by row or by column, or a Latin square (each value once in every row and column).
 * d1 = one changing rule (count, add/remove, union, shapeRow or colorCol; all else constant, "?" bottom-left);
 * d2 = two changing rules on different attributes, one along the rows and one down the columns; d3 = count,
 * add/remove or union together with a Latin square, both changing inside every row.
 * Options are a balanced 2×2 set (ADR §5): key / A′ / B′ / A′B′, where A′ breaks attribute A, B′ breaks attribute B
 * and A′B′ breaks both with the same wrong values (invariants count as rules; at d1, B is an invariant). Every
 * attribute then splits 2:2 or 4:0 over the four options, so no majority vote over the options finds the key.
 * figureGridOracle.ts checks all of this independently over 10,000 seeds per difficulty.
 */

type Grid<T> = T[];
type Main = 'count' | 'marks' | 'union' | 'shapeRow' | 'shapeCol' | 'colorRow' | 'colorCol';
type Attr = 'shape' | 'color' | 'count' | 'marks' | 'fill' | 'size';
type Pattern = 'const' | 'row' | 'col' | 'latin';
/** A figure as the values the rules act on (marks as a bit mask); a distractor is the key with some fields swapped. */
interface Spec {
    readonly shape: Shape; readonly color: FigColor; readonly count: number;
    readonly marks: number; readonly fill: FigFill; readonly size: Size;
}

const FLAT: readonly Shape[] = ['circle', 'square', 'triangle', 'star', 'heart'];
const at = (i: number) => [Math.floor(i / 3), i % 3] as const;
const sides = (mask: number): MarkSide[] => MARK_SIDES.filter((_, i) => mask & (1 << i));
const bit = (s: MarkSide) => 1 << MARK_SIDES.indexOf(s);
const SMALL_MASKS = Array.from({ length: 15 }, (_, i) => i + 1).filter(m => sides(m).length <= 2);

/** One attribute over the grid: three values laid out by row, by column, as a Latin square, or one value everywhere. */
function layout<T>(rng: Rng, pool: readonly T[], pattern: Pattern): { readonly grid: Grid<T>; readonly values: T[] } {
    const values = shuffled(rng, pool).slice(0, 3);
    const [p, q] = [shuffled(rng, [0, 1, 2]), shuffled(rng, [0, 1, 2])];
    const grid = Array.from({ length: 9 }, (_, i) => {
        const [r, c] = at(i);
        return values[pattern === 'const' ? 0 : pattern === 'row' ? r : pattern === 'col' ? c : (p[r] + q[c]) % 3];
    });
    return { grid, values };
}

/** Row masks [c0, c1, c0 ∪ c1]: c0 and c1 each have a dot the other lacks; no column repeats a value. */
function unionRows(rng: Rng): Grid<number> {
    for (;;) {
        const rows = [0, 1, 2].map(() => {
            for (;;) {
                const [a, b] = [pick(rng, SMALL_MASKS), pick(rng, SMALL_MASKS)];
                if ((a & ~b) && (b & ~a)) return [a, b, a | b];
            }
        });
        if ([0, 1, 2].every(c => new Set(rows.map(r => r[c])).size === 3)) return rows.flat();
    }
}

interface Rules { readonly main: Main; readonly second?: 'shapeRow' | 'colorRow' | 'shapeLatin' | 'colorLatin' }

function chooseRules(rng: Rng, difficulty: Difficulty): Rules {
    if (difficulty === 1) return { main: pick(rng, ['count', 'marks', 'union', 'shapeRow', 'colorCol'] as const) };
    if (difficulty === 3) return { main: pick(rng, ['count', 'marks', 'union'] as const), second: pick(rng, ['shapeLatin', 'colorLatin'] as const) };
    const main = pick(rng, ['count', 'marks', 'union', 'colorCol', 'shapeCol'] as const);
    return { main, second: main === 'colorCol' ? 'shapeRow' : main === 'shapeCol' ? 'colorRow' : pick(rng, ['shapeRow', 'colorRow'] as const) };
}

export function matrixV2Puzzle(rng: Rng, difficulty: Difficulty): FigurePuzzle {
    const { main, second } = chooseRules(rng, difficulty);
    const patternOf = (a: 'shape' | 'color'): Pattern => (main === `${a}Row` || second === `${a}Row` ? 'row'
        : main === `${a}Col` ? 'col' : second === `${a}Latin` ? 'latin' : 'const');
    const shape = layout(rng, FLAT, patternOf('shape'));
    const color = layout<FigColor>(rng, COLORS, patternOf('color'));
    const fill: FigFill = pick(rng, FILLS);
    const says: string[] = [];
    // count: 1, 2, 3 or 3, 2, 1 along every row
    const up = rng() < 0.5;
    const counts = Array.from({ length: 9 }, (_, i) => (main === 'count' ? (up ? at(i)[1] + 1 : 3 - at(i)[1]) : 1));
    if (main === 'count') says.push(`בכל שורה, מימין לשמאל, יש בכל פעם צורה אחת ${up ? 'יותר' : 'פחות'}`);
    // marks: one dot added (or removed) per step, the same dot in every row; d1 starts every row the same
    let masks: Grid<number> = Array.from({ length: 9 }, () => 0);
    const [d1, d2, a, b] = shuffled(rng, MARK_SIDES);
    const adding = rng() < 0.5;
    if (main === 'marks') {
        const one = pick(rng, [0, bit(a)]);
        const bases = difficulty === 1 ? [one, one, one] : shuffled(rng, [0, bit(a), bit(b)]);
        masks = bases.flatMap(base => {
            const seq = [base, base | bit(d1), base | bit(d1) | bit(d2)];
            return adding ? seq : seq.reverse();
        });
        says.push(adding
            ? `בכל שורה, מימין לשמאל, נוספת בכל צעד נקודה אחת: קודם נקודה ${sideName(d1)}, ואחר כך נקודה ${sideName(d2)}`
            : `בכל שורה, מימין לשמאל, נעלמת בכל צעד נקודה אחת: קודם הנקודה ${sideName(d2)}, ואחר כך הנקודה ${sideName(d1)}`);
    }
    if (main === 'union') {
        masks = unionRows(rng);
        says.push('בכל שורה, בתמונה השמאלית יש את כל הנקודות של שתי התמונות שמימין לה, ביחד');
    }
    const SAY: Readonly<Record<Pattern, readonly [string, string]>> = {
        row: ['בכל שורה יש אותה צורה', 'בכל שורה יש אותו צבע'],
        col: ['בכל טור יש אותה צורה', 'בכל טור יש אותו צבע'],
        latin: ['בכל שורה ובכל טור כל צורה מופיעה פעם אחת', 'בכל שורה ובכל טור כל צבע מופיע פעם אחת'],
        const: ['', ''],
    };
    if (patternOf('shape') !== 'const') says.push(SAY[patternOf('shape')][0]);
    if (patternOf('color') !== 'const') says.push(SAY[patternOf('color')][1]);

    const make = (s: Spec): Figure => ({
        shape: s.shape, color: s.color, size: s.size, rot: 0, count: s.count,
        ...(s.fill !== 'solid' ? { fill: s.fill } : {}), ...(s.marks ? { marks: sides(s.marks) } : {}),
    });
    const specAt = (i: number): Spec => ({ shape: shape.grid[i], color: color.grid[i], count: counts[i], marks: masks[i], fill, size: 2 });
    // union leaves c0 and c1 open (many pairs have the same union), so its "?" is always the leftmost cell, c2
    const missing = difficulty === 1 ? 8 : main === 'union' ? 3 * intBetween(rng, 0, 2) + 2 : intBetween(rng, 0, 8);
    const keySpec = specAt(missing);
    const key = make(keySpec);
    const [r, c] = at(missing);
    const marksChannel = main === 'marks' || main === 'union';

    /** One wrong value for one attribute, drawn once per item, so A′ and B′ compose into A′B′. */
    const wrongFor = (attr: Attr): Partial<Spec> => {
        switch (attr) {
            case 'shape': return { shape: pick(rng, (patternOf('shape') === 'const' ? FLAT : shape.values).filter(x => x !== key.shape)) };
            case 'color': return { color: pick(rng, (patternOf('color') === 'const' ? COLORS : color.values).filter(x => x !== key.color)) };
            case 'count': return { count: main === 'count' ? pick(rng, [key.count - 1, key.count + 1].filter(n => n >= 1)) : 2 };
            // only a marks channel changes marks. add/remove: the neighbour's dots (no change this step);
            // union: only one of the two cells to the right
            case 'marks': return { marks: main === 'marks' ? masks[3 * r + (c === 0 ? 1 : c - 1)] : masks[3 * r + intBetween(rng, 0, 1)] };
            case 'fill': return { fill: pick(rng, FILLS.filter(x => x !== fill)) };
            // size 3 (SCALE[3] = 1) fills the whole cell and would cover the frame dots, so a marks puzzle only shrinks
            case 'size': return { size: marksChannel ? 1 : pick(rng, [1, 3] as const) };
        }
    };
    // marks are drawn on every copy, so count and marks never mix: a puzzle uses one of the two channels
    const changing: Attr[] = [
        ...(patternOf('shape') !== 'const' ? ['shape' as const] : []), ...(patternOf('color') !== 'const' ? ['color' as const] : []),
        ...(main === 'count' ? ['count' as const] : []), ...(marksChannel ? ['marks' as const] : []),
    ];
    const fixed: readonly Attr[] = marksChannel ? ['shape', 'color', 'fill', 'size'] : ['shape', 'color', 'fill', 'size', 'count'];
    const invariants = shuffled(rng, fixed.filter(x => !changing.includes(x)));
    // d1: A = the one changing rule, B = an invariant; d2 / d3: A and B = the two changing rules
    const [attrA, attrB] = [...changing, ...invariants];
    const [wrongA, wrongB] = [wrongFor(attrA), wrongFor(attrB)];
    const options = [key, make({ ...keySpec, ...wrongA }), make({ ...keySpec, ...wrongB }), make({ ...keySpec, ...wrongA, ...wrongB })];
    const cells = Array.from({ length: 9 }, (_, i) => (i === missing ? null : make(specAt(i))));
    return {
        kind: 'matrix', board: { layout: 'grid', cells }, options,
        explanation: `${says.map(s => `${s}.`).join(' ')} לכן חסר ${label(key)}.`,
    };
}

import type { Difficulty } from '../types';
import {
    COLORS, FILLS, MARK_SIDES, colorName, label, shapeName, sideName, sizeName,
    type FigColor, type FigFill, type Figure, type MarkSide, type Rotation, type Shape, type Size,
} from './figures';
import type { FigurePuzzle } from './figureSeries';
import { intBetween, pick, shuffled, type Rng } from './prng';

/**
 * Figure series v2 (ADR 2026-12-gifted-prep-stage-b §5; figureSeries.ts stays the Stage-A maker). Every row is 4 shown
 * cells + "?" (null), so it fits 5 cells inside 375 px. Cells are in logical order 0 … 3, then "?"; the row is drawn
 * dir="rtl", so cell 0 is rightmost and "?" leftmost. Rules:
 *  - size2: small ↔ large alternation (period 2); never with marks, because size 3 (SCALE[3] = 1) fills the whole
 *    cell and would cover the frame dots;
 *  - fill2 / color2: two different fills / colours alternating (period 2; colour only paired, never alone at d1);
 *  - rotation of a pointing shape (arrow, triangle, flag): a quarter turn either way, or a half turn (period 2);
 *  - marks: one dot added, or removed, per step, going round the frame clockwise or anticlockwise (4 steps).
 * Every alternation shows two full repeats in the 4 shown cells (A, B, A, B → A), each at its own random phase.
 * d1 = one changing rule (size2, fill2, rotation or marks), all else constant; d2 = two rules with the same period
 * (2: size2 / fill2 / color2, or half turn + color2; 4: quarter turn + marks); d3 = exactly two rules with different
 * periods (quarter turn + fill2, size2 or color2; marks + fill2 or color2), never three at once. 4 shown cells pin
 * every rule: an alternation ([0, 1, 0, 1] → 0), a turn its fixed step ([0, 90, 180, 270] → 0), and marks all
 * 4 steps from empty to full or back ([0 … 3] → 4).
 * Options are the balanced 2×2 set of figureGrid2.ts (ADR §5): key / A′ / B′ / A′B′, where A′ breaks attribute A,
 * B′ breaks attribute B and A′B′ both, with the same wrong values (invariants count as rules; at d1, B is one).
 * figureSeriesOracle.ts checks all of this independently over 10,000 seeds per difficulty.
 */

type Turn = 'rot90' | 'rot270' | 'rot180';
type Rule = 'size2' | 'fill2' | 'color2' | Turn | 'marks';
type Attr = 'shape' | 'color' | 'fill' | 'size' | 'rot' | 'marks';
/** A figure as the values the rules act on (marks as a bit mask); a distractor is the key with some fields swapped. */
interface Spec {
    readonly shape: Shape; readonly color: FigColor; readonly fill: FigFill;
    readonly size: Size; readonly rot: Rotation; readonly marks: number;
}

const ATTR_OF: Readonly<Record<Rule, Attr>> = {
    size2: 'size', fill2: 'fill', color2: 'color', rot90: 'rot', rot270: 'rot', rot180: 'rot', marks: 'marks',
};
const TURN: Readonly<Record<Turn, { readonly step: number; readonly say: string }>> = {
    rot90: { step: 90, say: 'רבע סיבוב עם כיוון השעון' },
    rot270: { step: 270, say: 'רבע סיבוב נגד כיוון השעון' },
    rot180: { step: 180, say: 'חצי סיבוב' },
};
const FILL_SAY: Readonly<Record<FigFill, string>> = { solid: 'מלא', outline: 'חלול', striped: 'מפוספס' };
/**
 * A turning series uses only shapes whose turn is seen; every other series only shapes whose turn is not (canon
 * zeroes their rot). A wrong shape stays in the same group, so it never erases or adds a rotation by accident.
 */
const POINTING: readonly Shape[] = ['arrow', 'triangle', 'flag'];
const UPRIGHT: readonly Shape[] = ['circle', 'square', 'star', 'heart'];
const SIZES: readonly Size[] = [1, 2, 3];
const INVARIANTS: readonly Attr[] = ['shape', 'color', 'fill', 'size'];

const bit = (s: MarkSide) => 1 << MARK_SIDES.indexOf(s);
const sides = (mask: number): MarkSide[] => MARK_SIDES.filter((_, i) => mask & (1 << i));
const make = (s: Spec): Figure => ({
    shape: s.shape, color: s.color, size: s.size, rot: s.rot, count: 1,
    ...(s.fill !== 'solid' ? { fill: s.fill } : {}), ...(s.marks ? { marks: sides(s.marks) } : {}),
});

function chooseRules(rng: Rng, difficulty: Difficulty): readonly Rule[] {
    const turn = pick(rng, ['rot90', 'rot270', 'rot180'] as const);
    const quarter = pick(rng, ['rot90', 'rot270'] as const);
    if (difficulty === 1) {
        const one = pick(rng, ['size2', 'fill2', 'turn', 'marks'] as const);
        return [one === 'turn' ? turn : one];
    }
    if (difficulty === 2) {
        const samePeriod: readonly (readonly Rule[])[] = [
            ['size2', 'fill2'], ['size2', 'color2'], ['fill2', 'color2'], ['rot180', 'color2'], [quarter, 'marks'],
        ];
        return pick(rng, samePeriod);
    }
    // period 4 (quarter turn or marks) against period 2; marks never with size2 (size 3 would cover the dots)
    const mixed: readonly (readonly Rule[])[] = [
        [quarter, 'fill2'], [quarter, 'size2'], [quarter, 'color2'], ['marks', 'fill2'], ['marks', 'color2'],
    ];
    return pick(rng, mixed);
}

/** Shown cells before the "?": every rule is pinned by 4 (see the header), and 4 + "?" fits a 375 px row. */
const SHOWN = 4;

export function seriesV2Puzzle(rng: Rng, difficulty: Difficulty): FigurePuzzle {
    const rules = chooseRules(rng, difficulty);
    const has = (r: Rule) => rules.includes(r);
    const turn = (['rot90', 'rot270', 'rot180'] as const).find(has);
    const marking = has('marks');
    const shape = pick(rng, turn ? POINTING : UPRIGHT);
    const colors = shuffled(rng, COLORS).slice(0, has('color2') ? 2 : 1);
    const fills = has('fill2') ? shuffled(rng, FILLS).slice(0, 2) : [pick(rng, FILLS)];
    const sizes: readonly Size[] = has('size2') ? (rng() < 0.5 ? [1, 3] : [3, 1])
        : [pick(rng, SIZES.filter(s => !(marking && s === 3)))];
    // independent phases (a list of one has offset 0), so fill and colour never march in lockstep
    const offSize = intBetween(rng, 0, sizes.length - 1);
    const offFill = intBetween(rng, 0, fills.length - 1);
    const offColor = intBetween(rng, 0, colors.length - 1);
    const start = turn ? pick(rng, [0, 90, 180, 270] as const) : 0;
    const step = turn ? TURN[turn].step : 0;
    // marks: the four sides in the order they come or go, from any side, clockwise (+1) or anticlockwise (+3 ≡ −1)
    const first = intBetween(rng, 0, 3);
    const way = rng() < 0.5 ? 1 : 3;
    const order = [0, 1, 2, 3].map(j => MARK_SIDES[(first + way * j) % 4]);
    const adding = rng() < 0.5;
    const done = (i: number) => order.slice(0, i).reduce((m, s) => m | bit(s), 0);
    const specAt = (i: number): Spec => ({
        shape, color: colors[(i + offColor) % colors.length], fill: fills[(i + offFill) % fills.length],
        size: sizes[(i + offSize) % sizes.length],
        rot: ((start + i * step) % 360) as Rotation, marks: !marking ? 0 : adding ? done(i) : 15 & ~done(i),
    });
    const keySpec = specAt(SHOWN);
    const key = make(keySpec);
    const prev = specAt(SHOWN - 1);

    /** One wrong value for one attribute, drawn once per item, so A′ and B′ compose into A′B′. */
    const wrongFor = (attr: Attr): Partial<Spec> => {
        switch (attr) {
            case 'shape': return { shape: pick(rng, (turn ? POINTING : UPRIGHT).filter(x => x !== shape)) };
            case 'color': return { color: pick(rng, (colors.length > 1 ? colors : COLORS).filter(x => x !== keySpec.color)) };
            case 'fill': return { fill: pick(rng, (fills.length > 1 ? fills : FILLS).filter(x => x !== keySpec.fill)) };
            // size2: the other size; a marks series only shrinks: size 3 would cover the frame dots
            case 'size': return { size: pick(rng, has('size2') ? sizes.filter(s => s !== keySpec.size)
                : SIZES.filter(s => s !== keySpec.size && !(marking && s === 3))) };
            // did not turn this step, or turned the wrong way (both the same for a half turn)
            case 'rot': return { rot: pick(rng, [prev.rot, ((keySpec.rot + 180) % 360) as Rotation]) };
            // no dot added or removed this step
            case 'marks': return { marks: prev.marks };
        }
    };
    const changing = shuffled(rng, rules.map(r => ATTR_OF[r]));
    const invariants = shuffled(rng, INVARIANTS.filter(a => !changing.includes(a)));
    // d1: A = the one changing rule, B = an invariant; d2 / d3: A and B = two of the changing rules
    const [attrA, attrB] = [...changing, ...invariants];
    const [wrongA, wrongB] = [wrongFor(attrA), wrongFor(attrB)];
    const options = [key, make({ ...keySpec, ...wrongA }), make({ ...keySpec, ...wrongB }), make({ ...keySpec, ...wrongA, ...wrongB })];

    const again = (names: readonly string[]) => `${names.join(', ')}, ושוב מההתחלה`;
    const say = (r: Rule): string => {
        switch (r) {
            // from cell 0, so the order said matches the row (and each phase offset)
            case 'size2': return `הגודל חוזר בסדר קבוע: ${again([0, 1].map(i => sizeName(specAt(i).size)))}`;
            case 'fill2': return `המילוי חוזר בסדר קבוע: ${again([0, 1].map(i => FILL_SAY[specAt(i).fill]))}`;
            case 'color2': return `הצבע חוזר בסדר קבוע: ${again([0, 1].map(i => colorName(specAt(i).color)))}`;
            case 'rot90': case 'rot270': case 'rot180': return `בכל צעד ה${shapeName(shape)} מסתובב ${TURN[r].say}`;
            case 'marks': return `${adding ? 'נוספת' : 'נעלמת'} בכל צעד נקודה אחת, מסביב למסגרת: ${order.map(s => sideName(s)).join(', ')}`;
        }
    };
    const cells = [...Array.from({ length: SHOWN }, (_, i) => make(specAt(i))), null];
    return {
        // FigurePuzzle.kind is Stage-A's closed set (figureSeries.ts, not edited); figuralItem keys on the family instead
        kind: turn ? 'rotation' : 'size', board: { layout: 'row', cells }, options,
        explanation: `${rules.map(r => `${say(r)}.`).join(' ')} לכן עכשיו בא ${label(key)}.`,
    };
}

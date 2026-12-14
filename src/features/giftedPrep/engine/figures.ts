/**
 * Figures for the shape-pattern picture puzzles: a shape with a colour, size, rotation and count.
 * Rendered as SVG (components/PrepFigure.tsx); the option text is the figure's canonical Hebrew label,
 * which doubles as its accessible name and as the equivalence key (two options never look the same).
 */

export const SHAPES = ['circle', 'square', 'triangle', 'star', 'heart', 'arrow', 'flag'] as const;
export const COLORS = ['red', 'blue', 'green', 'yellow', 'purple'] as const;
export type Shape = typeof SHAPES[number];
export type FigColor = typeof COLORS[number];
export type Size = 1 | 2 | 3;
export type Rotation = 0 | 90 | 180 | 270;
/** Stage-B (ADR 2026-12 §5): absent = 'solid', today's figure. */
export const FILLS = ['solid', 'outline', 'striped'] as const;
export type FigFill = typeof FILLS[number];
/** Small dots on the cell frame, physical sides (not flipped by RTL), always stored in this order. */
export const MARK_SIDES = ['top', 'right', 'bottom', 'left'] as const;
export type MarkSide = typeof MARK_SIDES[number];

export interface Figure {
    readonly shape: Shape;
    readonly color: FigColor;
    readonly size: Size;
    /** Clockwise degrees; 0 = pointing up. Only meaningful for shapes that point (see POINTING). */
    readonly rot: Rotation;
    readonly count: number;
    /**
     * Mirrored left-right before the rotation (drawn as rotate(rot) of the mirror image). Only the flag looks
     * different in a mirror; every other shape here is symmetric about its own up-down axis.
     */
    readonly flip?: boolean;
    /** Stage-B only; Stage-A makers never set it. */
    readonly fill?: FigFill;
    /** Stage-B only: dots on these sides of the cell (any order, duplicates allowed; canon sorts them). */
    readonly marks?: readonly MarkSide[];
}

/**
 * A stem layout: a row (series, odd one out), a 3×3 grid, or an analogy (cells A, B, C, null read as
 * "A is to B as C is to ?"); `null` is the missing "?" cell.
 */
export interface FigureBoard {
    readonly layout: 'row' | 'grid' | 'analogy';
    readonly cells: readonly (Figure | null)[];
}

/**
 * Only the arrow, the triangle and the flag show which way they point: every quarter turn of them looks different.
 * A circle or square looks the same at every quarter turn, and the star and heart are only ever drawn upright,
 * so their rotation is not part of what the child sees. Of these, only the flag (cloth on one side of the pole)
 * changes in a mirror; the others are their own mirror image (proved on the drawn vertices in figureSymmetry.test).
 */
const POINTING: readonly Shape[] = ['arrow', 'triangle', 'flag'];
const CHIRAL: readonly Shape[] = ['flag'];

/** The sides in MARK_SIDES order, each once. */
export const sortMarks = (marks: readonly MarkSide[] = []): MarkSide[] => MARK_SIDES.filter(s => marks.includes(s));

/**
 * The figure as the child sees it: rotation dropped for shapes that do not point, the mirror for shapes it cannot
 * change, a solid fill and no marks left out (so a Stage-A figure canonicalizes exactly as before), marks sorted.
 */
export function canon(f: Figure): Figure {
    const { flip, fill, marks, ...rest } = f;
    const sides = sortMarks(marks);
    return {
        ...rest, rot: POINTING.includes(f.shape) ? f.rot : 0, ...(flip && CHIRAL.includes(f.shape) ? { flip: true } : {}),
        ...(fill && fill !== 'solid' ? { fill } : {}), ...(sides.length ? { marks: sides } : {}),
    };
}

const SHAPE_HE: Readonly<Record<Shape, readonly [string, string]>> = {
    circle: ['עיגול', 'עיגולים'], square: ['ריבוע', 'ריבועים'], triangle: ['משולש', 'משולשים'],
    star: ['כוכב', 'כוכבים'], heart: ['לב', 'לבבות'], arrow: ['חץ', 'חצים'], flag: ['דגל', 'דגלים'],
};
const COLOR_HE: Readonly<Record<FigColor, readonly [string, string]>> = {
    red: ['אדום', 'אדומים'], blue: ['כחול', 'כחולים'], green: ['ירוק', 'ירוקים'],
    yellow: ['צהוב', 'צהובים'], purple: ['סגול', 'סגולים'],
};
const SIZE_HE: Readonly<Record<Size, readonly [string, string]>> = {
    1: ['קטן', 'קטנים'], 2: ['בינוני', 'בינוניים'], 3: ['גדול', 'גדולים'],
};
const DIR_HE: Readonly<Record<Rotation, string>> = { 0: 'למעלה', 90: 'ימינה', 180: 'למטה', 270: 'שמאלה' };

export const shapeName = (s: Shape, plural = false) => SHAPE_HE[s][plural ? 1 : 0];
export const colorName = (c: FigColor, plural = false) => COLOR_HE[c][plural ? 1 : 0];
export const sizeName = (s: Size, plural = false) => SIZE_HE[s][plural ? 1 : 0];
export const dirName = (r: Rotation) => DIR_HE[r];

/** The side the flag's cloth hangs on: a quarter turn clockwise from where the pole points, or anticlockwise if mirrored. */
const clothSide = (f: Figure): Rotation => (((f.rot + (f.flip ? 270 : 90)) % 360) as Rotation);

const FILL_HE: Readonly<Record<Exclude<FigFill, 'solid'>, readonly [string, string]>> = {
    outline: ['חלול', 'חלולים'], striped: ['מפוספס', 'מפוספסים'],
};
const MARK_HE: Readonly<Record<MarkSide, string>> = { top: 'למעלה', right: 'מימין', bottom: 'למטה', left: 'משמאל' };
export const sideName = (s: MarkSide) => MARK_HE[s];

/** "עם נקודה למעלה" / "עם נקודות למעלה, מימין ולמטה" (sides in MARK_SIDES order). */
function marksName(marks: readonly MarkSide[]): string {
    const sides = sortMarks(marks).map(s => MARK_HE[s]);
    if (sides.length === 0) return 'בלי נקודות';
    if (sides.length === 1) return `עם נקודה ${sides[0]}`;
    return `עם נקודות ${sides.slice(0, -1).join(', ')} ו${sides[sides.length - 1]}`;
}
/** canon drops a solid fill, so only the drawn fills are ever named. */
const fillName = (fill: Exclude<FigFill, 'solid'>, plural = false) => FILL_HE[fill][plural ? 1 : 0];

/**
 * "משולש כחול גדול שמצביע ימינה" / "3 עיגולים אדומים קטנים" / "דגל ירוק בינוני שמצביע למעלה והבד ימינה" /
 * "ריבוע כחול בינוני חלול עם נקודות למעלה ומשמאל": every attribute that can be seen, so two figures have the
 * same label exactly when they look the same. A solid figure without marks reads exactly as in Stage A.
 */
export function label(fig: Figure): string {
    const f = canon(fig);
    const many = f.count > 1;
    const filled = f.fill && f.fill !== 'solid' ? ` ${fillName(f.fill, many)}` : '';
    const base = `${many ? `${f.count} ` : ''}${shapeName(f.shape, many)} ${colorName(f.color, many)} ${sizeName(f.size, many)}${filled}`;
    const dots = f.marks ? ` ${marksName(f.marks)}` : '';
    if (!POINTING.includes(f.shape)) return `${base}${dots}`;
    const points = `${base} ${many ? 'שמצביעים' : 'שמצביע'} ${dirName(f.rot)}`;
    return `${CHIRAL.includes(f.shape) ? `${points} והבד ${dirName(clothSide(f))}` : points}${dots}`;
}


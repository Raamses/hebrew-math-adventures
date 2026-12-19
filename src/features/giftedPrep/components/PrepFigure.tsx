import { useId } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { Figure, FigureBoard, FigColor, MarkSide } from '../engine/figures';
import { label, sortMarks } from '../engine/figures';
import { figureTransform, PATH } from '../engine/figurePaths';
import { cn } from '@/lib/utils';

/**
 * Colour-blind-friendlier saturated fills. Stage-A puzzles always change the shape too, but v2 colour rules
 * (figureGrid2.ts) can vary colour alone, so the Hebrew label (the accessible name) always names the colour.
 */
const FILL: Readonly<Record<FigColor, string>> = {
    red: '#e11d48', blue: '#2563eb', green: '#16a34a', yellow: '#eab308', purple: '#9333ea',
};
/** Darker strokes for `outline` (no fill to carry the colour): each above 3:1 against the slate-50 cell (#f8fafc). */
const OUTLINE_STROKE: Readonly<Record<FigColor, string>> = {
    red: '#be123c', blue: '#1d4ed8', green: '#15803d', yellow: '#b45309', purple: '#7e22ce',
};

/** Dot centres on the physical sides of the 40×40 cell (SVG coordinates ignore dir="rtl", so right stays right). */
const MARK_AT: Readonly<Record<MarkSide, readonly [number, number]>> = {
    top: [20, 3.5], right: [36.5, 20], bottom: [20, 36.5], left: [3.5, 20],
};

/**
 * One copy of the figure. `outline` = no fill and a thick darker stroke in the figure's colour; its width is in
 * screen pixels (`vectorEffect` sits on the shape itself, since it is not inherited from the `<g>`), so a small or
 * a 3-copy figure keeps a readable ring instead of shrinking with SCALE. `striped` = wide diagonal stripes in its
 * colour (a pattern per glyph, id from useId so two glyphs never share or clash); marks = dark dots with a white
 * ring on the cell frame, drawn after the shape (outside its transform) so they never turn.
 */
function Glyph({ fig, px }: { readonly fig: Figure; readonly px: number }) {
    const patternId = `prep-stripes-${useId().replace(/[^\w-]/g, '')}`;
    const fill = fig.fill ?? 'solid';
    const outline = fill === 'outline';
    const color = FILL[fig.color];
    const paint = outline ? 'none' : fill === 'striped' ? `url(#${patternId})` : color;
    const vectorEffect = outline ? 'non-scaling-stroke' : undefined;
    return (
        <svg viewBox="0 0 40 40" width={px} height={px} aria-hidden="true" className="shrink-0">
            {fill === 'striped' && (
                <defs>
                    <pattern id={patternId} patternUnits="userSpaceOnUse" width={8} height={8} patternTransform="rotate(45)">
                        <rect width={8} height={8} fill="#ffffff" />
                        <rect width={4} height={8} fill={color} />
                    </pattern>
                </defs>
            )}
            <g transform={figureTransform(fig)} fill={paint} stroke={outline ? OUTLINE_STROKE[fig.color] : '#1e293b'}
                strokeWidth={outline ? 3.5 : 1.2} strokeLinejoin="round">
                {fig.shape === 'circle'
                    ? <circle cx={20} cy={20} r={16} vectorEffect={vectorEffect} />
                    : <path d={PATH[fig.shape]} vectorEffect={vectorEffect} />}
            </g>
            {sortMarks(fig.marks).map(side => (
                <circle key={side} data-mark={side} cx={MARK_AT[side][0]} cy={MARK_AT[side][1]} r={3}
                    fill="#1e293b" stroke="#ffffff" strokeWidth={1} />
            ))}
        </svg>
    );
}

/** One figure (all `count` copies), named for screen readers by its Hebrew label. */
export function PrepFigure({ fig, px = 40, className }: { readonly fig: Figure; readonly px?: number; readonly className?: string }) {
    const copies = Array.from({ length: fig.count }, (_, i) => i);
    return (
        <span role="img" aria-label={label(fig)} className={cn('inline-flex flex-wrap items-center justify-center gap-0.5', className)}>
            {copies.map(i => <Glyph key={i} fig={fig} px={fig.count > 2 ? Math.round(px * 0.6) : px} />)}
        </span>
    );
}

/** The asked cell is named like a figure (role="img"), "סימן שאלה" as in the pyramid/series; the drawn "?" is hidden. */
const Cell = ({ fig }: { readonly fig: Figure | null }) => (
    <div className="min-w-[56px] min-h-[56px] rounded-xl bg-slate-50 flex items-center justify-center">
        {fig ? <PrepFigure fig={fig} /> : (
            <span role="img" aria-label="סימן שאלה" className="font-rubik text-3xl font-black text-indigo-600">
                <span aria-hidden="true">?</span>
            </span>
        )}
    </div>
);

/**
 * "A is to B as C is to ?": two pairs, each read right to left with an arrow from the first figure to the
 * second. dir="rtl" is pinned here (not inherited), so A always sits rightmost and "?" leftmost, and the
 * arrow (not a bidi-mirrored glyph) points the way the child reads.
 */
function AnalogyRow({ cells }: { readonly cells: readonly (Figure | null)[] }) {
    const pair = (from: Figure | null, to: Figure | null, n: number) => (
        <div data-testid={`prep-analogy-pair-${n}`} className="flex items-center gap-1 rounded-2xl border border-slate-200 p-1.5">
            <Cell fig={from} />
            <ArrowLeft size={22} aria-hidden="true" className="shrink-0 text-indigo-500" />
            <Cell fig={to} />
        </div>
    );
    return (
        <div dir="rtl" data-testid="prep-figures" data-layout="analogy"
            className="rounded-2xl bg-white border border-slate-200 p-3 flex flex-wrap items-center justify-center gap-3">
            {pair(cells[0], cells[1], 1)}
            <span className="sr-only">כמו</span>
            {pair(cells[2], cells[3], 2)}
        </div>
    );
}

/**
 * A series row, a 3×3 grid or an analogy. dir="rtl" is pinned on the board itself (ADR 2026-12 §4), not
 * inherited: cell 0 is rightmost, a series reads right to left like the booklet and each matrix row too.
 */
export function FigureBoardView({ board }: { readonly board: FigureBoard }) {
    if (board.layout === 'analogy') return <AnalogyRow cells={board.cells} />;
    return (
        <div
            dir="rtl"
            data-testid="prep-figures"
            data-layout={board.layout}
            className={cn('rounded-2xl bg-white border border-slate-200 p-3 gap-2',
                board.layout === 'grid' ? 'grid grid-cols-3 max-w-[260px] mx-auto' : 'flex flex-wrap justify-center')}
        >
            {board.cells.map((cell, i) => <Cell key={i} fig={cell} />)}
        </div>
    );
}

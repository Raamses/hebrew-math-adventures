import { Fragment, useId } from 'react';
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
/**
 * Darker strokes for `outline` (no fill to carry the colour): each above 3:1 against the slate-50 cell (#f8fafc).
 * Yellow stays bright yellow (a dark amber read as brown/orange), so it is drawn over a dark backing ring instead.
 */
const OUTLINE_STROKE: Readonly<Record<FigColor, string>> = {
    red: '#be123c', blue: '#1d4ed8', green: '#15803d', yellow: '#eab308', purple: '#7e22ce',
};
const BACKING = '#1e293b';

interface Paint { readonly stroke?: string; readonly strokeWidth?: number; readonly fill?: string }
/** The bare shape in 40×40 units, with optional paint overriding its `<g>`. */
const ShapeEl = ({ fig, vectorEffect, paint }: { readonly fig: Figure; readonly vectorEffect?: 'non-scaling-stroke'; readonly paint?: Paint }) => (
    fig.shape === 'circle'
        ? <circle cx={20} cy={20} r={16} vectorEffect={vectorEffect} {...paint} />
        : <path d={PATH[fig.shape]} vectorEffect={vectorEffect} {...paint} />
);

/**
 * Dot centres on the physical sides of the 40×40 cell (SVG coordinates ignore dir="rtl", so right stays right).
 * The viewBox stays 0 0 40 40 (100% Stage-A/B shape scale) with overflow-visible: r 4.2 + half the 1.1 ring
 * reaches ~4.35 units (3.5-4.35 px) past the frame into the cell's 6-8 px padding, 2.27 units clear of size=2 tips.
 */
const MARK_AT: Readonly<Record<MarkSide, readonly [number, number]>> = {
    top: [20, 0.4], right: [39.6, 20], bottom: [20, 39.6], left: [0.4, 20],
};

/**
 * One copy of the figure. `outline` = no fill and a thick darker stroke in the figure's colour; its width is in
 * screen pixels (`vectorEffect` sits on the shape itself, since it is not inherited from the `<g>`), so a small or
 * a 3-copy figure keeps a readable ring instead of shrinking with SCALE. `striped` = wide diagonal stripes in its
 * colour (a pattern per glyph, id from useId so two glyphs never share or clash); marks = dark dots with a white
 * ring on the cell frame, drawn after the shape (outside its transform) so they never turn. Every glyph keeps the
 * 0 0 40 40 viewBox, so a shape's scale is identical in 0-dot and marked cells (`size` alone sets it); the dots
 * overflow the frame (overflow-visible), clear of even star/arrow tips.
 */
function Glyph({ fig, px }: { readonly fig: Figure; readonly px: number }) {
    const patternId = `prep-stripes-${useId().replace(/[^\w-]/g, '')}`;
    const fill = fig.fill ?? 'solid';
    const outline = fill === 'outline';
    const color = FILL[fig.color];
    const paint = outline ? 'none' : fill === 'striped' ? `url(#${patternId})` : color;
    const vectorEffect = outline ? 'non-scaling-stroke' : undefined;
    // yellow outline: a dark ring under a bright yellow one, so it reads as yellow and still clears 3:1
    const backed = outline && fig.color === 'yellow';
    return (
        <svg viewBox="0 0 40 40" width={px} height={px} aria-hidden="true" className="shrink-0 overflow-visible">
            {fill === 'striped' && (
                <defs>
                    <pattern id={patternId} patternUnits="userSpaceOnUse" width={8} height={8} patternTransform="rotate(45)">
                        <rect width={8} height={8} fill="#ffffff" />
                        <rect width={4} height={8} fill={color} />
                    </pattern>
                </defs>
            )}
            <g transform={figureTransform(fig)} fill={paint} stroke={outline ? OUTLINE_STROKE[fig.color] : '#1e293b'}
                strokeWidth={backed ? 3 : outline ? 3.5 : 1.2} strokeLinejoin="round">
                {backed ? (
                    <>
                        <ShapeEl fig={fig} vectorEffect={vectorEffect} paint={{ stroke: BACKING, strokeWidth: 5.2, fill: 'none' }} />
                        <ShapeEl fig={fig} vectorEffect={vectorEffect} paint={{ stroke: OUTLINE_STROKE.yellow, strokeWidth: 3, fill: 'none' }} />
                    </>
                ) : <ShapeEl fig={fig} vectorEffect={vectorEffect} />}
            </g>
            {sortMarks(fig.marks).map(side => (
                <circle key={side} data-mark={side} cx={MARK_AT[side][0]} cy={MARK_AT[side][1]} r={4.2}
                    fill="#1e293b" stroke="#ffffff" strokeWidth={1.1} />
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
const Cell = ({ fig, compact = false }: { readonly fig: Figure | null; readonly compact?: boolean }) => (
    <div className={cn('rounded-xl bg-slate-50 flex items-center justify-center',
        compact ? 'min-w-[44px] min-h-[44px] sm:min-w-[56px] sm:min-h-[56px]' : 'min-w-[56px] min-h-[56px]')}>
        {fig ? <PrepFigure fig={fig} px={compact ? 32 : 40} /> : (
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
 * A series row puts a small hidden ← between cells; its compact cells keep 5 cells + 4 arrows on one line at 375 px
 * (5 × 44 + 4 × 14 + 8 × 2 = 292 px, plus p-2 and the border).
 */
export function FigureBoardView({ board }: { readonly board: FigureBoard }) {
    if (board.layout === 'analogy') return <AnalogyRow cells={board.cells} />;
    const row = board.layout === 'row';
    return (
        <div
            dir="rtl"
            data-testid="prep-figures"
            data-layout={board.layout}
            className={cn('rounded-2xl bg-white border border-slate-200',
                row ? 'p-2 sm:p-3 flex flex-nowrap items-center justify-center gap-0.5 sm:gap-1.5'
                    : 'p-3 gap-2 grid grid-cols-3 max-w-[260px] mx-auto')}
        >
            {board.cells.map((cell, i) => (
                <Fragment key={i}>
                    <Cell fig={cell} compact={row} />
                    {row && i < board.cells.length - 1 && <ArrowLeft size={14} aria-hidden="true" className="shrink-0 text-slate-400" />}
                </Fragment>
            ))}
        </div>
    );
}

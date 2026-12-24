import { BookOpen } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { PrepStem } from '../types';
import { pickText } from '../engine/niqqud';
import { BidiText } from './BidiText';
import { FigureBoardView } from './PrepFigure';

interface ItemStemProps {
    readonly stem: PrepStem;
    /** Prefer the vocalized twins when they exist. */
    readonly niqqud?: boolean;
}

/**
 * Number pyramid as equal-width bricks in centered rows: with equal widths and gaps, every brick sits
 * exactly over the gap between the two bricks it is the sum of. Always LTR (numbers).
 */
function PyramidView({ rows }: { readonly rows: readonly (readonly string[])[] }) {
    return (
        <div dir="ltr" className="unicode-bidi-isolate rounded-2xl bg-white border border-slate-200 py-4 flex flex-col items-center gap-1.5" data-testid="prep-pyramid">
            {rows.map((row, r) => (
                <div key={r} className="flex justify-center gap-1.5">
                    {row.map((cell, c) => (
                        <div
                            key={c}
                            aria-label={cell === '' ? 'ריק' : cell === '?' ? undefined : cell}
                            data-testid="prep-pyramid-brick"
                            className={cell === '?'
                                ? 'w-16 h-12 rounded-lg border-2 border-indigo-500 bg-indigo-50 text-indigo-700 flex items-center justify-center font-rubik text-3xl font-black'
                                : 'w-16 h-12 rounded-lg border-2 border-amber-400 bg-amber-50 text-slate-800 flex items-center justify-center font-rubik text-2xl font-bold'}
                        >
                            {cell === '?' ? <><span aria-hidden="true">?</span><span className="sr-only" dir="rtl">סימן שאלה</span></> : cell}
                        </div>
                    ))}
                </div>
            ))}
        </div>
    );
}

/** Circle centres for the triangle cells, in the order of PrepStem.triangle (viewBox 240 × 210). */
const TRIANGLE_AT: readonly (readonly [number, number])[] = [[120, 28], [74, 105], [28, 182], [120, 182], [212, 182], [166, 105]];

/** Screen-reader name of a triangle circle: 'ריק' when empty, 'סימן שאלה' for the asked one (as in the pyramid/series). */
const cellName = (c: string) => (c === '' ? 'ריק' : c === '?' ? 'סימן שאלה' : c);

/** Magic triangle: a drawn triangle with 6 circles, corners and middles of each side. Always LTR (numbers). */
function TriangleView({ cells }: { readonly cells: readonly string[] }) {
    return (
        <div dir="ltr" className="unicode-bidi-isolate rounded-2xl bg-white border border-slate-200 py-3 flex justify-center" data-testid="prep-triangle">
            <svg viewBox="0 0 240 210" width={240} height={210} role="img" aria-label={cells.map(cellName).join(', ')}>
                <polygon points="120,28 28,182 212,182" fill="none" stroke="#f59e0b" strokeWidth={4} strokeLinejoin="round" />
                {cells.map((c, i) => (
                    <g key={i} data-testid="prep-triangle-cell">
                        <circle cx={TRIANGLE_AT[i][0]} cy={TRIANGLE_AT[i][1]} r={22} fill={c === '?' ? '#eef2ff' : '#fffbeb'} stroke={c === '?' ? '#6366f1' : '#f59e0b'} strokeWidth={3} />
                        <text x={TRIANGLE_AT[i][0]} y={TRIANGLE_AT[i][1]} textAnchor="middle" dominantBaseline="central"
                            className="font-rubik" fontSize={c === '?' ? 24 : 20} fontWeight={800} fill={c === '?' ? '#4338ca' : '#1e293b'}>{c}</text>
                    </g>
                ))}
            </svg>
        </div>
    );
}

/**
 * Number series as a row of chips read right to left (ADR 2026-12-gifted-prep-stage-b §4): dir="rtl" is pinned on
 * the row, so t0 sits rightmost and '?' sits at the asked term (leftmost/last for quant v2 rows, interior for Stage-A gap items), while each term is its own LTR isolate so 125 never reads 521.
 * Chips are min-w-[34px] below sm and sm:min-w-[44px] from sm up; flex-wrap breaks a long row onto a second line,
 * so it wraps cleanly with no horizontal overflow at 375px.
 */
function SeriesRowView({ terms }: { readonly terms: readonly string[] }) {
    return (
        <div dir="rtl" className="rounded-2xl bg-white border border-slate-200 p-3 flex flex-wrap items-center justify-center gap-1.5" data-testid="prep-series">
            {terms.map((term, i) => (
                <span
                    key={i}
                    dir="ltr"
                    className={cn(
                        'unicode-bidi-isolate font-rubik rounded-xl border-2 flex items-center justify-center',
                        'min-w-[34px] h-9 px-1.5 text-base sm:min-w-[44px] sm:h-11 sm:px-2.5 sm:text-xl',
                        term === '?' ? 'border-indigo-500 bg-indigo-50 text-indigo-700 font-black' : 'border-slate-200 bg-slate-50 text-slate-800 font-bold',
                    )}
                >
                    {term === '?' ? <><span aria-hidden="true">?</span><span className="sr-only" dir="rtl">סימן שאלה</span></> : term}
                </span>
            ))}
        </div>
    );
}

/** Passage (if any), question text and an LTR-isolated equation (vault/rules/rtl-hebrew.md). */
export function ItemStem({ stem, niqqud = false }: ItemStemProps) {
    const pick = (plain?: string, voc?: string) => pickText(niqqud, plain, voc);
    const passage = stem.passage;
    return (
        <div className="space-y-3">
            {stem.passage && (
                <article className="rounded-2xl bg-amber-50 border border-amber-200 p-4" data-testid="prep-passage">
                    <h2 className="flex items-center gap-2 font-bold text-amber-900 mb-2">
                        <BookOpen size={18} aria-hidden="true" /> {pick(passage?.title, passage?.titleNiqqud)}
                    </h2>
                    <p className="text-lg leading-relaxed text-slate-800 whitespace-pre-line">{pick(passage?.text, passage?.textNiqqud)}</p>
                </article>
            )}
            {stem.text && (
                <p className="text-xl font-bold text-slate-800 leading-snug whitespace-pre-line" data-testid="prep-question"><BidiText text={pick(stem.text, stem.textNiqqud)} /></p>
            )}
            {stem.pictureLines && (
                <div className="rounded-2xl bg-white border border-slate-200 py-3 space-y-2" data-testid="prep-picture-lines">
                    {stem.pictureLines.map(line => (
                        <div key={line} dir="ltr" className="unicode-bidi-isolate font-rubik text-3xl font-bold text-center text-slate-800 tracking-wide">
                            {line}
                        </div>
                    ))}
                </div>
            )}
            {stem.pyramid && <PyramidView rows={stem.pyramid} />}
            {stem.triangle && <TriangleView cells={stem.triangle} />}
            {stem.series && <SeriesRowView terms={stem.series} />}
            {stem.figures && <FigureBoardView board={stem.figures} />}
            {stem.equation && (
                <div
                    dir="ltr"
                    className="unicode-bidi-isolate font-rubik text-4xl font-black text-center text-indigo-700 py-2"
                    data-testid="prep-equation"
                >
                    {stem.equation}
                </div>
            )}
        </div>
    );
}

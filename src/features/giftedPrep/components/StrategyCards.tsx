import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Grid3x3, ListX, PencilLine, SkipForward, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { usePrepT } from '../hooks/usePrepT';

/** The 4 one-minute strategy cards, in reading order (ADR 2026-12-gifted-prep-stage-b §8, B7). */
const STRATEGY_CARDS = ['eliminate', 'skip', 'grid', 'noBlank'] as const;
export type StrategyCardKey = (typeof STRATEGY_CARDS)[number];

const ICON_CLASS = 'shrink-0 text-teal-600';
/** Static elements (not component types) so nothing is chosen as a component during render. */
const ICON: Readonly<Record<StrategyCardKey, ReactNode>> = {
    eliminate: <ListX size={24} aria-hidden="true" className={ICON_CLASS} />,
    // the sheet is always RTL: "forward" points left
    skip: <SkipForward size={24} aria-hidden="true" className={cn(ICON_CLASS, '-scale-x-100')} />,
    grid: <Grid3x3 size={24} aria-hidden="true" className={ICON_CLASS} />,
    noBlank: <PencilLine size={24} aria-hidden="true" className={ICON_CLASS} />,
};

interface StrategyCardsProps {
    /** Header close button and Escape; also ends the last card when no `onDone` is given. */
    readonly onClose: () => void;
    /** Primary action on the last card (e.g. "start the test" before the first Stage-B mock). */
    readonly onDone?: () => void;
    /** Label of the last card's primary button; defaults to `prep.strategy.done`. */
    readonly primaryLabel?: string;
}

const NAV = 'flex items-center justify-center gap-1 rounded-2xl font-bold px-4 min-h-[48px]';

/** Calm in-place sheet: one card at a time, step pills 1..4, previous / next, close always available. */
export function StrategyCards({ onClose, onDone, primaryLabel }: StrategyCardsProps) {
    const { t } = usePrepT();
    const [step, setStep] = useState(0);
    const dialogRef = useRef<HTMLDivElement>(null);
    const total = STRATEGY_CARDS.length;
    const card = STRATEGY_CARDS[step];
    const last = step === total - 1;

    // Move focus into the sheet on open; give it back to the opener on close.
    useEffect(() => {
        const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        dialogRef.current?.focus();
        return () => opener?.focus();
    }, []);

    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        if (e.key === 'Escape') onClose();
    };

    return (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-4">
            <div
                ref={dialogRef}
                tabIndex={-1}
                role="dialog"
                aria-modal="true"
                aria-labelledby="prep-strategy-title"
                aria-describedby="prep-strategy-intro"
                dir="rtl"
                onKeyDown={onKeyDown}
                data-testid="prep-strategy-sheet"
                className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-3xl bg-white p-5 space-y-4 shadow-xl text-start outline-none"
            >
                <header className="flex items-start gap-3">
                    <div className="flex-1 min-w-0">
                        <h2 id="prep-strategy-title" className="text-xl font-black text-slate-800">{t($ => $.prep.strategy.title)}</h2>
                        <p id="prep-strategy-intro" className="text-sm text-slate-500">{t($ => $.prep.strategy.intro)}</p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label={t($ => $.prep.strategy.close)}
                        data-testid="prep-strategy-close"
                        className="w-11 h-11 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0"
                    >
                        <X size={20} aria-hidden="true" />
                    </button>
                </header>

                <div className="flex justify-center gap-2" role="group" aria-label={t($ => $.prep.strategy.steps)}>
                    {STRATEGY_CARDS.map((key, i) => (
                        <button
                            key={key}
                            type="button"
                            onClick={() => setStep(i)}
                            aria-current={i === step ? 'step' : undefined}
                            aria-label={t($ => $.prep.strategy.stepLabel, { n: i + 1, title: t($ => $.prep.strategy.cards[key].title) })}
                            data-testid={`prep-strategy-step-${i}`}
                            className={cn(
                                'w-11 h-11 rounded-full font-bold transition-colors',
                                i === step ? 'bg-teal-500 text-white' : i < step ? 'bg-teal-100 text-teal-700' : 'bg-slate-100 text-slate-500',
                            )}
                        >
                            {i + 1}
                        </button>
                    ))}
                </div>

                <article
                    data-testid="prep-strategy-card"
                    data-card={card}
                    aria-live="polite"
                    className="rounded-2xl bg-teal-50 border border-teal-100 p-4 space-y-2"
                >
                    <p className="text-sm font-bold text-teal-700">{t($ => $.prep.strategy.step, { n: step + 1, total })}</p>
                    <h3 className="flex items-center gap-2 text-lg font-black text-slate-800">
                        {ICON[card]}
                        <span data-testid="prep-strategy-card-title">{t($ => $.prep.strategy.cards[card].title)}</span>
                    </h3>
                    <p className="text-slate-700 leading-relaxed">{t($ => $.prep.strategy.cards[card].body)}</p>
                    <p className="rounded-xl bg-white px-3 py-2 text-slate-600 leading-relaxed">{t($ => $.prep.strategy.cards[card].example)}</p>
                </article>

                <div className="grid grid-cols-2 gap-3">
                    <button
                        type="button"
                        disabled={step === 0}
                        onClick={() => setStep(step - 1)}
                        data-testid="prep-strategy-prev"
                        className={cn(NAV, 'bg-slate-100 text-slate-700', step === 0 && 'opacity-50')}
                    >
                        <ChevronRight size={20} aria-hidden="true" />
                        {t($ => $.prep.strategy.prev)}
                    </button>
                    {last ? (
                        <button
                            type="button"
                            onClick={onDone ?? onClose}
                            data-testid="prep-strategy-done"
                            className={cn(NAV, 'bg-teal-500 text-white active:scale-[0.98] transition-transform')}
                        >
                            {primaryLabel ?? t($ => $.prep.strategy.done)}
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={() => setStep(step + 1)}
                            data-testid="prep-strategy-next"
                            className={cn(NAV, 'bg-teal-500 text-white active:scale-[0.98] transition-transform')}
                        >
                            {t($ => $.prep.strategy.next)}
                            <ChevronLeft size={20} aria-hidden="true" />
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}

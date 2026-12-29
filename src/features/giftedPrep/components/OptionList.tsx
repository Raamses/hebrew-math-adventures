import { cn } from '@/lib/utils';
import type { Figure } from '../engine/figures';
import { PrepFigure } from './PrepFigure';

export const OPTION_LABELS = ['א', 'ב', 'ג', 'ד'] as const;

interface OptionListProps {
    readonly options: readonly string[];
    /** Index the child chose, or undefined while unanswered. */
    readonly chosen?: number | null;
    /** Show right/wrong colours (learning mode). In mock mode only the chosen option is marked. */
    readonly reveal: boolean;
    readonly answerIndex: number;
    readonly onChoose: (index: number) => void;
    /** Shape puzzles: draw these instead of the text (the text stays as the accessible name). */
    readonly figures?: readonly Figure[];
    /** Options already tried and ruled out (Learn 1-retry): shown muted and not tappable. */
    readonly disabledIndices?: readonly number[];
}

/** Numbers and short exercises ("23 + 15") render LTR-isolated, or RTL bidi would flip them to "15 + 23". */
const isMath = (s: string) => /^\d+( [+\-−] \d+)*$/.test(s);

/** Four answer buttons, RTL-ordered with Hebrew labels א–ד; numbers are LTR-isolated. */
export function OptionList({ options, chosen, reveal, answerIndex, onChoose, figures, disabledIndices }: OptionListProps) {
    // Learning mode locks after the first tap (feedback shown); in the mock a choice can change until Next
    const locked = reveal && chosen !== undefined && chosen !== null;
    return (
        <div className="grid grid-cols-1 gap-2 @container" role="radiogroup">
            {options.map((opt, i) => {
                const isChosen = chosen === i;
                const isRight = reveal && locked && i === answerIndex;
                const isWrong = reveal && isChosen && i !== answerIndex;
                const isEliminated = disabledIndices?.includes(i) ?? false;
                const isDisabled = locked || isEliminated;
                return (
                    <button
                        key={i}
                        type="button"
                        role="radio"
                        aria-checked={isChosen}
                        disabled={isDisabled}
                        onClick={() => onChoose(i)}
                        data-testid={`prep-option-${i}`}
                        data-eliminated={isEliminated ? 'true' : undefined}
                        data-correct={reveal && locked ? String(i === answerIndex) : undefined}
                        className={cn(
                            'flex items-center gap-3 rounded-2xl border-2 bg-white px-4 py-3 text-start min-h-[56px] transition-colors',
                            !locked && !isEliminated && 'border-slate-200 active:bg-slate-50',
                            isEliminated && !locked && 'border-rose-200 bg-rose-50/50 opacity-60',
                            locked && !isRight && !isWrong && !isChosen && 'border-slate-100 opacity-70',
                            isChosen && !reveal && 'border-indigo-500 bg-indigo-50',
                            isRight && 'border-emerald-500 bg-emerald-50',
                            isWrong && 'border-rose-400 bg-rose-50',
                        )}
                    >
                        <span className="w-8 h-8 shrink-0 rounded-full bg-slate-100 text-slate-600 font-bold flex items-center justify-center">
                            {OPTION_LABELS[i]}
                        </span>
                        {figures?.[i] ? (
                            <PrepFigure fig={figures[i]} px={44} />
                        ) : isMath(opt) ? (
                            <span dir="ltr" className="unicode-bidi-isolate font-rubik text-2xl font-bold text-slate-800">{opt}</span>
                        ) : (
                            <span className="text-lg text-slate-800 leading-snug">{opt}</span>
                        )}
                    </button>
                );
            })}
        </div>
    );
}

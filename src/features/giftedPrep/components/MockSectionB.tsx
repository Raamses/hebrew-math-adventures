'use client';
import { useCallback, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { SessionAnswer } from '../hooks/usePrepSession';
import { mmss, useCountdown } from '../hooks/useCountdown';
import { usePrepT } from '../hooks/usePrepT';
import { usePrepAnalytics } from '../hooks/usePrepAnalytics';
import { usePrepProgress } from '../context/PrepProgressContext';
import { pickOptions, pickText } from '../engine/niqqud';
import { buildMockBAnswers, countBlanks, mockBAttempts, navCellClass, type MockPartB } from '../engine/mockB';
import { BidiText } from './BidiText';
import { ItemStem } from './ItemStem';
import { OptionList } from './OptionList';
import { QuitControl } from './QuitConfirm';

interface MockSectionBProps {
    readonly part: MockPartB;
    readonly partIndex: number;
    readonly partCount: number;
    /** Called once per section with one answer per timed item (blank = `chosen: null`) and the seconds used. */
    readonly onDone: (answers: readonly SessionAnswer[], usedSeconds: number) => void;
    readonly onQuit: () => void;
}

type Phase = 'example' | 'timed' | 'done';

const PRIMARY = 'rounded-2xl bg-indigo-600 text-white font-bold py-3 min-h-[52px]';
const SECONDARY = 'rounded-2xl bg-white border border-slate-200 text-slate-700 font-bold py-3 min-h-[52px] disabled:opacity-40';

/**
 * One Stage-B section (ADR 2026-12-gifted-prep-stage-b §3): an untimed example with its key and explanation,
 * then the timed items with free skip and return through an RTL numbered strip. Ends on "finish" or expiry.
 */
export function MockSectionB({ part, partIndex, partCount, onDone, onQuit }: MockSectionBProps) {
    const { t } = usePrepT();
    const { niqqud, addAttempt } = usePrepProgress();
    const analytics = usePrepAnalytics();
    const total = part.items.length;
    const [phase, setPhase] = useState<Phase>('example');
    const [menuPaused, setMenuPaused] = useState(false);
    const [exampleChoice, setExampleChoice] = useState<number | undefined>(undefined);
    const [index, setIndex] = useState(0);
    const [choices, setChoices] = useState<readonly (number | null)[]>(() => part.items.map(() => null));
    const [blanksOpen, setBlanksOpen] = useState(false);
    const choicesRef = useRef(choices);
    const msRef = useRef<number[]>(part.items.map(() => 0));
    const indexRef = useRef(0);
    const shownAt = useRef(0);
    const finishedRef = useRef(false);

    /** Adds the time on the open item to its response time. */
    const spend = useCallback(() => {
        const now = Date.now();
        msRef.current[indexRef.current] += now - shownAt.current;
        shownAt.current = now;
    }, []);

    /** Ends the section exactly once (expiry and the finish button can race). */
    const finish = useCallback((usedSec: number) => {
        if (finishedRef.current) return;
        finishedRef.current = true;
        spend();
        const final = choicesRef.current;
        mockBAttempts(part.items, final, msRef.current, Date.now()).forEach((a, i) => {
            addAttempt(a);
            analytics.itemAnswered(part.items[i], a.correct, a.ms, 'mock');
        });
        setBlanksOpen(false);
        setPhase('done');
        onDone(buildMockBAnswers(part.items, final), usedSec);
    }, [part.items, spend, addAttempt, analytics, onDone]);

    const expireNow = useCallback(() => finish(part.seconds), [finish, part.seconds]);
    const left = useCountdown(part.seconds, phase !== 'timed' || menuPaused, expireNow);
    const { min, sec } = mmss(left);

    const pauseChange = (paused: boolean) => {
        // time on the pause sheet is not response time
        if (phase === 'timed') { if (paused) spend(); else shownAt.current = Date.now(); }
        setMenuPaused(paused);
    };
    const startTimed = () => { shownAt.current = Date.now(); setPhase('timed'); };
    const goTo = (i: number) => { spend(); indexRef.current = i; setIndex(i); };
    const choose = (c: number) => {
        choicesRef.current = choicesRef.current.map((v, i) => (i === index ? c : v));
        setChoices(choicesRef.current);
    };
    const askFinish = () => {
        if (countBlanks(choicesRef.current) > 0) setBlanksOpen(true);
        else finish(part.seconds - left);
    };

    if (phase === 'done') return null;
    const ex = part.example;
    const item = part.items[index];
    const blankCount = countBlanks(choices);

    return (
        <div className="max-w-xl mx-auto px-4 py-4 space-y-4" data-testid="prep-mockb-section">
            <header className="flex items-center gap-3">
                <QuitControl onQuit={onQuit} onPauseChange={pauseChange} />
                <div className="flex-1 min-w-0">
                    <div className="text-sm font-bold text-slate-500">
                        {t($ => $.prep.sections[part.section])} · {partIndex + 1}/{partCount}
                        {phase === 'example'
                            ? <span className="ms-2 rounded-lg bg-slate-100 px-2 py-0.5 text-slate-600" data-testid="prep-mockb-example-badge">{t($ => $.prep.mockB.exampleBadge)}</span>
                            : ` · ${t($ => $.prep.player.question, { n: index + 1, total })}`}
                    </div>
                    {phase === 'timed' && <div className="text-xs text-slate-400">{t($ => $.prep.mockB.noBackAcross)}</div>}
                </div>
                <div className="flex items-center gap-1 rounded-xl bg-white border border-slate-200 px-3 py-2 text-slate-700 font-bold" data-testid="prep-timer" aria-live="off">
                    <Clock size={16} aria-hidden="true" />
                    <span dir="ltr" className="unicode-bidi-isolate font-rubik tabular-nums">{`${min}:${sec}`}</span>
                </div>
            </header>

            {phase === 'example' ? (
                <>
                    <p className="text-slate-600" data-testid="prep-mockb-example-hint">{t($ => $.prep.mockB.exampleHint)}</p>
                    <ItemStem stem={ex.stem} niqqud={niqqud} />
                    <OptionList
                        options={pickOptions(niqqud, ex.options, ex.optionsNiqqud)}
                        figures={ex.optionFigures}
                        chosen={exampleChoice}
                        reveal={exampleChoice !== undefined}
                        answerIndex={ex.answerIndex}
                        onChoose={c => { if (exampleChoice === undefined) setExampleChoice(c); }}
                    />
                    {exampleChoice !== undefined && (
                        <>
                            <p className="rounded-2xl bg-white border border-slate-200 p-4 text-slate-700 leading-relaxed" data-testid="prep-mockb-explanation">
                                <BidiText text={pickText(niqqud, ex.explanation, ex.explanationNiqqud)} />
                            </p>
                            <button type="button" onClick={startTimed} data-testid="prep-mockb-start" className={cn(PRIMARY, 'w-full')}>
                                {t($ => $.prep.mockB.start)}
                            </button>
                        </>
                    )}
                </>
            ) : (
                <>
                    <nav dir="rtl" className="flex flex-wrap gap-1.5" data-testid="prep-mockb-strip">
                        {part.items.map((it, i) => (
                            <button
                                key={it.id}
                                type="button"
                                onClick={() => goTo(i)}
                                data-testid={`prep-mockb-nav-${i}`}
                                data-answered={choices[i] !== null ? 'true' : 'false'}
                                aria-current={i === index ? 'step' : undefined}
                                className={cn('w-10 h-10 rounded-xl border-2 font-rubik font-bold tabular-nums', navCellClass(i === index, choices[i] !== null))}
                            >
                                {i + 1}
                            </button>
                        ))}
                    </nav>
                    <ItemStem stem={item.stem} niqqud={niqqud} />
                    <OptionList
                        options={pickOptions(niqqud, item.options, item.optionsNiqqud)}
                        figures={item.optionFigures}
                        chosen={choices[index]}
                        reveal={false}
                        answerIndex={item.answerIndex}
                        onChoose={choose}
                    />
                    {blanksOpen ? (
                        <div role="dialog" aria-labelledby="prep-mockb-blanks-text" className="rounded-2xl bg-white border border-slate-200 p-4 space-y-3" data-testid="prep-mockb-blanks-dialog">
                            <p id="prep-mockb-blanks-text" className="text-slate-700 leading-relaxed">💡 {t($ => $.prep.mockB.blanksLeft, { count: blankCount })}</p>
                            <div className="grid grid-cols-2 gap-3">
                                <button type="button" onClick={() => setBlanksOpen(false)} data-testid="prep-mockb-go-back" className={PRIMARY}>{t($ => $.prep.mockB.goBack)}</button>
                                <button type="button" onClick={() => finish(part.seconds - left)} data-testid="prep-mockb-finish-anyway" className={SECONDARY}>{t($ => $.prep.mockB.finishAnyway)}</button>
                            </div>
                        </div>
                    ) : (
                        <div className="grid grid-cols-3 gap-2">
                            <button type="button" onClick={() => goTo(index - 1)} disabled={index === 0} data-testid="prep-mockb-prev" className={SECONDARY}>{t($ => $.prep.mockB.prev)}</button>
                            <button type="button" onClick={askFinish} data-testid="prep-mockb-finish" className={PRIMARY}>{t($ => $.prep.mockB.finishSection)}</button>
                            <button type="button" onClick={() => goTo(index + 1)} disabled={index === total - 1} data-testid="prep-mockb-next" className={SECONDARY}>{t($ => $.prep.mockB.next)}</button>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}

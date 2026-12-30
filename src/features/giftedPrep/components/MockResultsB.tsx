// Stage-B mock screens: exports both MockIntroB (before the mock) and MockResultsB (after it).
import { Lightbulb, Timer } from 'lucide-react';
import type { MockPartB, StageBSection } from '../engine/mockB';
import { SECTION_EMOJI } from '../engine/sections';
import { mmss } from '../hooks/useCountdown';
import { usePrepT } from '../hooks/usePrepT';
import { BidiText } from './BidiText';
import { PrepCoinsReward } from './PrepCoinsReward';

const LRI = '\u{2066}';
const PDI = '\u{2069}';
const PRIMARY = 'rounded-2xl bg-indigo-600 text-white font-bold py-3 min-h-[52px]';
const SECONDARY = 'rounded-2xl bg-white border border-slate-200 text-slate-700 font-bold py-3 min-h-[52px]';

/** One finished Stage-B section as the results screen shows it (time used is display-only, never stored). */
export interface PartResultB {
    readonly section: StageBSection;
    readonly answered: number;
    readonly correct: number;
    readonly total: number;
    readonly usedSeconds: number;
}

interface MockIntroBProps {
    readonly parts: readonly MockPartB[];
    readonly onStart: () => void;
    readonly onBack: () => void;
}

/** Before the Stage-B mock: the three sections, their length, and that each opens with an untimed example. */
export function MockIntroB({ parts, onStart, onBack }: MockIntroBProps) {
    const { t } = usePrepT();
    return (
        <div className="max-w-xl mx-auto px-4 py-6 space-y-4" data-testid="prep-mockb-intro">
            <h1 className="text-2xl font-black text-slate-800 flex items-center gap-2"><Timer aria-hidden="true" /> {t($ => $.prep.mockB.introTitle)}</h1>
            <p className="text-lg text-slate-700 leading-relaxed">{t($ => $.prep.mockB.intro)}</p>
            <ul className="space-y-2">
                {parts.map(p => (
                    <li key={p.section} className="flex items-center justify-between gap-3 rounded-2xl bg-white border border-slate-200 px-4 py-3" data-testid={`prep-mockb-intro-${p.section}`}>
                        <span className="font-bold text-slate-700"><span aria-hidden="true">{SECTION_EMOJI[p.section]}</span> {t($ => $.prep.sections[p.section])}</span>
                        <span className="text-slate-500">{t($ => $.prep.mock.partLine, { n: p.items.length, min: Math.round(p.seconds / 60) })}</span>
                    </li>
                ))}
            </ul>
            <div className="grid grid-cols-2 gap-3">
                <button type="button" onClick={onStart} data-testid="prep-mockb-begin" className={PRIMARY}>{t($ => $.prep.mock.start)}</button>
                <button type="button" onClick={onBack} data-testid="prep-mockb-back" className={SECONDARY}>{t($ => $.prep.mockB.home)}</button>
            </div>
        </div>
    );
}

interface MockResultsBProps {
    readonly results: readonly PartResultB[];
    readonly onAgain: () => void;
    readonly onHome: () => void;
}

/** End of the Stage-B mock: per-section answered / correct and time used, one strategy tip. No labels, no grades. */
export function MockResultsB({ results, onAgain, onHome }: MockResultsBProps) {
    const { t } = usePrepT();
    const correct = results.reduce((n, r) => n + r.correct, 0);
    const total = results.reduce((n, r) => n + r.total, 0);
    return (
        <div className="max-w-xl mx-auto px-4 py-8 space-y-5" data-testid="prep-mockb-results">
            <div className="text-center space-y-2">
                <div className="text-6xl" aria-hidden="true">🌟</div>
                <h1 className="text-3xl font-black text-slate-800">{t($ => $.prep.mockB.resultsTitle)}</h1>
                <p className="text-xl text-slate-700" data-testid="prep-mockb-total">{t($ => $.prep.summary.score, { correct, total })}</p>
                <PrepCoinsReward correct={correct} />
            </div>
            <ul className="space-y-2 text-start">
                {results.map(r => {
                    const { min, sec } = mmss(r.usedSeconds);
                    return (
                        <li key={r.section} className="rounded-2xl bg-white border border-slate-200 px-4 py-3 text-slate-700 space-y-1" data-testid={`prep-mockb-result-${r.section}`}>
                            <p className="font-bold"><span aria-hidden="true">{SECTION_EMOJI[r.section]}</span> {t($ => $.prep.sections[r.section])}</p>
                            <p data-testid={`prep-mockb-answered-${r.section}`}>{t($ => $.prep.mockB.answered, { answered: r.answered, total: r.total, correct: r.correct })}</p>
                            {/* the label stays RTL; only "m:ss" is an LTR-isolated run (LRI…PDI → BidiText span) */}
                            <p className="text-sm text-slate-500 tabular-nums" data-testid={`prep-mockb-time-${r.section}`}>
                                <BidiText text={t($ => $.prep.mockB.timeUsed, { min: `${LRI}${min}`, sec: `${sec}${PDI}` })} />
                            </p>
                        </li>
                    );
                })}
            </ul>
            <p className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-amber-900 leading-relaxed flex items-start gap-2" data-testid="prep-mockb-tip">
                <Lightbulb size={18} className="shrink-0 mt-1" aria-hidden="true" />
                <span>{t($ => $.prep.mockB.tip)}</span>
            </p>
            <div className="grid grid-cols-2 gap-3 pt-2">
                <button type="button" onClick={onAgain} data-testid="prep-mockb-again" className={PRIMARY}>{t($ => $.prep.mockB.again)}</button>
                <button type="button" onClick={onHome} data-testid="prep-mockb-home" className={SECONDARY}>{t($ => $.prep.mockB.home)}</button>
            </div>
        </div>
    );
}

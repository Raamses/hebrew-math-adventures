import { useState } from 'react';
import { ArrowRight, Lightbulb, Timer } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { PrepSection } from '../types';
import { SECTION_EMOJI, SECTION_ORDER, STAGE_B_ORDER, getSectionBuilder } from '../engine/sections';
import { usePrepT } from '../hooks/usePrepT';
import { usePrepProgress } from '../context/PrepProgressContext';
import { StrategyCards } from './StrategyCards';

interface PrepHubProps {
    readonly onBack: () => void;
    readonly onLearn: (section: PrepSection) => void;
    readonly onMock: () => void;
    /** Stage-B practice test; the button shows with the Stage-B track and is disabled without a handler. */
    readonly onMockB?: () => void;
}

/** Hub settings switch (niqqud, read-aloud): one pill style, wraps cleanly at 375px. */
const PILL = 'flex items-center gap-2 rounded-full bg-white border border-slate-200 px-4 py-2 text-slate-700 min-h-[44px]';

export function PrepHub({ onBack, onLearn, onMock, onMockB }: PrepHubProps) {
    const { t } = usePrepT();
    const { niqqud, setNiqqud, readAloud, setReadAloud, markStrategySeen } = usePrepProgress();
    // Strategy mini-lessons open as an in-hub sheet (ADR stage-b §8: no new route)
    const [strategyOpen, setStrategyOpen] = useState(false);
    // The mock runs the parts that have content (math always; reading once reviewed items exist)
    const mockReady = getSectionBuilder('math') !== undefined;
    // Stage B: only sections that have content (no "soon" tiles); the whole track hides when none is ready
    const stageB = STAGE_B_ORDER.filter(section => getSectionBuilder(section) !== undefined);

    const tile = (section: PrepSection) => {
        const ready = getSectionBuilder(section) !== undefined;
        return (
            <button
                key={section}
                type="button"
                disabled={!ready}
                onClick={() => onLearn(section)}
                data-testid={`prep-learn-${section}`}
                className={cn(
                    'flex items-center gap-3 rounded-2xl bg-white border border-slate-200 px-4 py-4 shadow-sm text-start min-h-[64px]',
                    ready ? 'active:scale-[0.98] transition-transform' : 'opacity-60',
                )}
            >
                <span className="text-3xl" aria-hidden="true">{SECTION_EMOJI[section]}</span>
                <span className="flex-1 font-bold text-lg text-slate-700">{t($ => $.prep.sections[section])}</span>
                <span className={cn('text-sm font-bold rounded-full px-3 py-1', ready ? 'bg-teal-100 text-teal-700' : 'bg-slate-100 text-slate-500')}>
                    {ready ? t($ => $.prep.hub.learn) : t($ => $.prep.hub.comingSoon)}
                </span>
            </button>
        );
    };

    return (
        <div className="max-w-xl mx-auto px-4 py-4 space-y-4">
            <header className="flex items-center gap-3">
                <button
                    type="button"
                    onClick={onBack}
                    data-testid="prep-back"
                    aria-label={t($ => $.prep.hub.back)}
                    className="w-11 h-11 rounded-xl bg-white shadow-sm border border-slate-200 flex items-center justify-center shrink-0"
                >
                    <ArrowRight size={22} className="ltr:rotate-180" aria-hidden="true" />
                </button>
                <div className="min-w-0">
                    <h1 className="text-2xl font-black text-slate-800">{t($ => $.prep.hub.title)}</h1>
                    <p className="text-slate-500">{t($ => $.prep.hub.subtitle)}</p>
                </div>
            </header>

            <div className="grid gap-3">
                {SECTION_ORDER.map(section => tile(section))}
            </div>

            {stageB.length > 0 && (
                <section className="space-y-3" data-testid="prep-stage-b" aria-labelledby="prep-stage-b-title">
                    <h2 id="prep-stage-b-title" className="text-lg font-black text-slate-700 text-start">{t($ => $.prep.hub.stageB)}</h2>
                    <div className="grid gap-3">{stageB.map(section => tile(section))}</div>
                    <button
                        type="button"
                        onClick={() => setStrategyOpen(true)}
                        data-testid="prep-strategy-open"
                        className="w-full flex items-center gap-3 rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-start min-h-[56px] active:scale-[0.98] transition-transform"
                    >
                        <Lightbulb size={24} className="text-amber-600 shrink-0" aria-hidden="true" />
                        <span className="flex-1">
                            <span className="block font-bold text-slate-700">{t($ => $.prep.strategy.hubButton)}</span>
                            <span className="block text-sm text-slate-500">{t($ => $.prep.strategy.hubHint)}</span>
                        </span>
                    </button>
                    <button
                        type="button"
                        disabled={!onMockB}
                        onClick={onMockB}
                        data-testid="prep-mock-b"
                        className={cn(
                            'w-full flex items-center gap-3 rounded-2xl bg-indigo-600 text-white px-4 py-4 shadow-md text-start min-h-[64px]',
                            onMockB ? 'active:scale-[0.98] transition-transform' : 'opacity-50',
                        )}
                    >
                        <Timer size={28} aria-hidden="true" />
                        <span className="flex-1">
                            <span className="block font-bold text-lg">{t($ => $.prep.mockB.hubButton)}</span>
                            <span className="block text-sm text-white/85">{t($ => $.prep.mockB.hubHint)}</span>
                        </span>
                    </button>
                </section>
            )}

            <button
                type="button"
                disabled={!mockReady}
                onClick={onMock}
                data-testid="prep-mock"
                className={cn(
                    'w-full flex items-center gap-3 rounded-2xl bg-indigo-600 text-white px-4 py-4 shadow-md text-start min-h-[64px]',
                    mockReady ? 'active:scale-[0.98] transition-transform' : 'opacity-50',
                )}
            >
                <Timer size={28} aria-hidden="true" />
                <span className="flex-1">
                    <span className="block font-bold text-lg">{t($ => $.prep.hub.mock)}</span>
                    <span className="block text-sm text-white/85">{mockReady ? t($ => $.prep.hub.mockHint) : t($ => $.prep.hub.comingSoon)}</span>
                </span>
            </button>

            <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                    type="button"
                    role="switch"
                    aria-checked={niqqud}
                    onClick={() => setNiqqud(!niqqud)}
                    data-testid="prep-niqqud-toggle"
                    className={PILL}
                >
                    <span className={cn('w-3 h-3 rounded-full', niqqud ? 'bg-emerald-500' : 'bg-slate-300')} aria-hidden="true" />
                    {niqqud ? t($ => $.prep.hub.niqqudOn) : t($ => $.prep.hub.niqqudOff)}
                </button>
                <button
                    type="button"
                    role="switch"
                    aria-checked={readAloud}
                    onClick={() => setReadAloud(!readAloud)}
                    data-testid="prep-read-aloud-toggle"
                    className={PILL}
                >
                    <span className={cn('w-3 h-3 rounded-full', readAloud ? 'bg-emerald-500' : 'bg-slate-300')} aria-hidden="true" />
                    {readAloud ? t($ => $.prep.hub.readAloudOn) : t($ => $.prep.hub.readAloudOff)}
                </button>
            </div>
            <p className="text-center text-xs text-slate-400">{t($ => $.prep.hub.hebrewOnly)}</p>
            {/* Dismissal/completion both mark strategy cards seen so Stage-B mock doesn't re-show them (ADR stage-b §8) */}
            {strategyOpen && <StrategyCards onClose={() => { markStrategySeen(); setStrategyOpen(false); }} />}
        </div>
    );
}

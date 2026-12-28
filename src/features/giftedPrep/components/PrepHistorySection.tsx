import { useMemo } from 'react';
import { cn } from '@/lib/utils';
import type { PrepMockSummary, PrepTrainingSession } from '../engine/progress';
import { usePrepT } from '../hooks/usePrepT';

interface PrepHistorySectionProps {
    readonly mocks: readonly PrepMockSummary[];
    readonly sessions: readonly PrepTrainingSession[];
}

/** Emerald >= 80, amber >= 50, rose below. */
function scoreTone(accuracy: number): string {
    if (accuracy >= 80) return 'border-emerald-200 bg-emerald-50 text-emerald-800';
    if (accuracy >= 50) return 'border-amber-200 bg-amber-50 text-amber-800';
    return 'border-rose-200 bg-rose-50 text-rose-800';
}

/**
 * PA-1 parent view: completed mock tests (overall + per section, skipped count) and recent training
 * sessions (section, score, median time). Plain scores only: no labels or rankings for the child.
 */
export function PrepHistorySection({ mocks, sessions }: PrepHistorySectionProps) {
    const { t, i18n } = usePrepT();
    const dateFormat = useMemo(
        () => new Intl.DateTimeFormat(i18n.language === 'he' ? 'he-IL' : 'en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }),
        [i18n.language],
    );
    const date = (ms: number) => <bdi dir="ltr">{dateFormat.format(new Date(ms))}</bdi>;

    return (
        <>
            <section data-testid="prep-mock-history" className="space-y-2">
                <h4 className="text-start font-bold">📝 {t($ => $.prep.parent.mocksTitle)}</h4>
                {mocks.length === 0 ? (
                    <p className="text-slate-500">{t($ => $.prep.parent.noMocks)}</p>
                ) : (
                    <ul className="space-y-2">
                        {mocks.map((m, i) => (
                            <li
                                key={`${m.at}-${i}`}
                                data-testid="prep-mock-card"
                                data-track={m.track}
                                className="space-y-2 rounded-lg border border-slate-200 bg-white p-2"
                            >
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-bold text-indigo-700">
                                        {t($ => (m.track === 'stageB' ? $.prep.parent.stageBMock : $.prep.parent.stageAMock))}
                                    </span>
                                    <span className="text-xs text-slate-500">{date(m.at)}</span>
                                    <span className="ms-auto flex items-center gap-2">
                                        <span className="font-bold">
                                            <bdi dir="ltr">
                                                {t($ => $.prep.parent.scoreFraction, { correct: m.correct, total: m.total })}
                                            </bdi>
                                        </span>
                                        <span
                                            data-testid="prep-mock-score"
                                            className={cn('rounded-full border px-2 py-0.5 text-xs font-bold', scoreTone(m.accuracy))}
                                        >
                                            <bdi dir="ltr">{t($ => $.prep.parent.percent, { n: m.accuracy })}</bdi>
                                        </span>
                                    </span>
                                </div>
                                {m.skipped > 0 && (
                                    <p data-testid="prep-mock-skipped" className="text-start text-xs text-slate-500">
                                        {t($ => $.prep.parent.skippedCount, { n: m.skipped })}
                                    </p>
                                )}
                                <ul className="flex flex-wrap gap-1">
                                    {m.sections.map(s => (
                                        <li
                                            key={s.section}
                                            data-testid="prep-mock-section-stat"
                                            data-section={s.section}
                                            className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700"
                                        >
                                            {t($ => $.prep.sections[s.section])}:{' '}
                                            <bdi dir="ltr">
                                                {t($ => $.prep.parent.scoreFraction, { correct: s.correct, total: s.total })}
                                            </bdi>{' '}
                                            (<bdi dir="ltr">{t($ => $.prep.parent.percent, { n: s.accuracy })}</bdi>)
                                        </li>
                                    ))}
                                </ul>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <section data-testid="prep-training-history" className="space-y-2">
                <h4 className="text-start font-bold">🕒 {t($ => $.prep.parent.sessionsTitle)}</h4>
                {sessions.length === 0 ? (
                    <p className="text-slate-500">{t($ => $.prep.parent.noSessions)}</p>
                ) : (
                    <ul className="divide-y divide-slate-200">
                        {sessions.map(s => (
                            <li
                                key={s.id}
                                data-testid="prep-training-session"
                                data-section={s.section}
                                className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1 text-start"
                            >
                                <span className="text-xs text-slate-500">{date(s.at)}</span>
                                <span className="font-medium">{t($ => $.prep.sections[s.section])}</span>
                                <span className="ms-auto flex items-center gap-3">
                                    <bdi dir="ltr">
                                        {t($ => $.prep.parent.scoreFraction, { correct: s.correct, total: s.attempts })}
                                    </bdi>
                                    <bdi dir="ltr">{t($ => $.prep.parent.percent, { n: s.accuracy })}</bdi>
                                    <span className="text-slate-500">
                                        <bdi dir="ltr">{t($ => $.prep.parent.seconds, { s: (s.medianMs / 1000).toFixed(1) })}</bdi>
                                    </span>
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </>
    );
}

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { SKILL_CONFIGS } from '../../lib/skillFocus';
import { SKILL_KEY_MAP } from '../../types/progress';
import type { SessionRecord } from '../../types/analytics';

const MODES = ['all', 'practice', 'bubble', 'memory', 'invaders', 'story'] as const;
type ModeFilter = (typeof MODES)[number];
const FOCUS_FALLBACK_KEYS = new Set(['mixed', 'sensory', 'memory', 'addition_missing', 'series_geometric']);
const MAX_ROWS = 20;

interface SessionHistoryListProps {
    readonly sessions: readonly SessionRecord[];
}

const pillClass = (pct: number): string => {
    if (pct >= 80) return 'bg-emerald-100 text-emerald-700';
    if (pct >= 60) return 'bg-amber-100 text-amber-700';
    if (pct >= 40) return 'bg-orange-100 text-orange-700';
    return 'bg-rose-100 text-rose-700';
};

export const SessionHistoryList: React.FC<SessionHistoryListProps> = ({ sessions }) => {
    const { t } = useTranslation();
    const [activeMode, setActiveMode] = useState<ModeFilter>('all');

    const modeLabel = (mode: string): string => t(`parent.history.modes.${mode}`, { defaultValue: mode });
    const focusLabel = (raw: string | undefined): string => {
        const key = raw ?? '';
        const canonical = SKILL_KEY_MAP[key] ?? key;
        if (Object.prototype.hasOwnProperty.call(SKILL_CONFIGS, canonical)) {
            return t(SKILL_CONFIGS[canonical].i18nKey);
        }
        if (FOCUS_FALLBACK_KEYS.has(canonical)) {
            return t(`parent.history.focuses.${canonical}`);
        }
        return t('parent.history.focuses.general');
    };
    const pctText = (pct: number): string => t('parent.history.percent', { pct });

    const newestFirst = [...sessions].reverse();
    const filtered = activeMode === 'all' ? newestFirst : newestFirst.filter(s => s.gameMode === activeMode);
    const displayed = filtered.slice(0, MAX_ROWS);

    const totalSec = filtered.reduce((sum, s) => sum + (s.durationSec ?? 0), 0);
    const totalCorrect = filtered.reduce((sum, s) => sum + (s.correct ?? 0), 0);
    const totalAttempts = filtered.reduce((sum, s) => sum + (s.attempts ?? 0), 0);
    const avgPct = totalAttempts > 0 ? Math.round((totalCorrect / totalAttempts) * 100) : 0;

    const stats: readonly { id: string; label: string; value: React.ReactNode }[] = [
        { id: 'count', label: t('parent.history.sessionsCount'), value: filtered.length },
        { id: 'minutes', label: t('parent.history.totalMinutes'), value: Math.round(totalSec / 60) },
        { id: 'accuracy', label: t('parent.history.avgAccuracy'), value: pctText(avgPct) },
    ];

    return (
        <section className="bg-white rounded-2xl shadow-sm border border-slate-100 p-5 space-y-4">
            <h3 className="text-lg font-bold text-slate-700 flex items-center gap-2">
                <span>🕒</span> {t('parent.history.title')}
            </h3>

            {sessions.length === 0 ? (
                <div data-testid="math-history-empty" className="text-center text-slate-400 py-8">
                    <div className="text-3xl mb-2">📭</div>
                    <p>{t('parent.history.empty')}</p>
                </div>
            ) : (
                <>
                    <div className="flex flex-wrap gap-2">
                        {MODES.map(mode => (
                            <button
                                key={mode}
                                type="button"
                                aria-pressed={activeMode === mode}
                                onClick={() => setActiveMode(mode)}
                                className={cn(
                                    'min-h-[44px] px-4 rounded-xl text-sm font-bold transition-all',
                                    activeMode === mode ? 'bg-blue-500 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
                                )}
                            >
                                {mode === 'all' ? t('parent.history.allModes') : t(`parent.history.modes.${mode}`)}
                            </button>
                        ))}
                    </div>

                    {filtered.length === 0 ? (
                        <p data-testid="math-history-empty-filtered" className="text-center text-slate-400 py-6">
                            {t('parent.history.emptyFiltered')}
                        </p>
                    ) : (
                        <>
                            <div className="grid grid-cols-3 gap-3 text-center">
                                {stats.map(stat => (
                                    <div key={stat.id} className="bg-slate-50 rounded-xl p-3">
                                        <bdi dir="ltr" data-testid={`math-history-stat-${stat.id}`} className="block text-xl font-black text-slate-700">
                                            {stat.value}
                                        </bdi>
                                        <div className="text-xs text-slate-500">{stat.label}</div>
                                    </div>
                                ))}
                            </div>

                            <ul className="space-y-2">
                                {displayed.map((s, idx) => {
                                    const correct = s.correct ?? 0;
                                    const attempts = s.attempts ?? 0;
                                    const durationSec = s.durationSec ?? 0;
                                    const pct = attempts > 0 ? Math.round((correct / attempts) * 100) : 0;
                                    return (
                                        <li
                                            key={`${s.date}-${s.gameMode}-${s.skillFocus}-${idx}`}
                                            data-testid="math-session-row"
                                            data-mode={s.gameMode}
                                            className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-slate-100 px-3 py-2 text-sm"
                                        >
                                            <bdi dir="ltr" className="text-xs text-slate-400">{s.date}</bdi>
                                            <span className="font-bold text-slate-700">{modeLabel(s.gameMode)}</span>
                                            <bdi className="text-slate-500">{focusLabel(s.skillFocus)}</bdi>
                                            <bdi dir="ltr" className="ms-auto text-slate-600">
                                                {t('parent.history.scoreFraction', { correct, attempts })}
                                            </bdi>
                                            <bdi dir="ltr" className={cn('rounded-full px-2 py-0.5 text-xs font-bold', pillClass(pct))}>
                                                {pctText(pct)}
                                            </bdi>
                                            <bdi dir="ltr" className="text-xs text-slate-400">
                                                {durationSec >= 60
                                                    ? t('parent.history.durationMin', { min: Math.round(durationSec / 60) })
                                                    : t('parent.history.durationSec', { sec: Math.round(durationSec) })}
                                            </bdi>
                                        </li>
                                    );
                                })}
                            </ul>
                        </>
                    )}
                </>
            )}
        </section>
    );
};

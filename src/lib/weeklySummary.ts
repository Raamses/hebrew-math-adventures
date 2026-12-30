import { israelDay, shiftDay } from './israelDate';
import { deriveSkillInsights } from './skillAnalysis';
import { resolveFocusLabel } from './skillFocus';
import {
    derivePrepMockSummaries, derivePrepTypeProgress, weakestPrepTypes,
} from '../features/giftedPrep/engine/progress';
import type { PrepProgressState, SkillTag } from '../features/giftedPrep/types';
import type { UserProfile } from '../types/user';

export type SummaryTranslate = (key: string, params?: Record<string, string | number>) => string;

export interface WeeklySummaryOptions {
    readonly today?: string;
    readonly t: SummaryTranslate;
    readonly prepSkillLabel?: (skill: SkillTag) => string;
}

/** WhatsApp-ready plain-text summary of the last 7 days (Math sessions + optional Thinking Academy prep). All copy comes from `opts.t`. */
export function buildWeeklyParentSummary(
    profile: UserProfile,
    prepProgress: PrepProgressState | null,
    opts: WeeklySummaryOptions,
): string {
    const { t } = opts;
    const today = opts.today ?? israelDay();
    const startDay = shiftDay(today, -6);
    const week = (profile.sessionHistory ?? []).filter(s => s.date >= startDay && s.date <= today);
    const totalSec = week.reduce((sum, s) => sum + (s.durationSec ?? 0), 0);
    const correct = week.reduce((sum, s) => sum + (s.correct ?? 0), 0);
    const attempts = week.reduce((sum, s) => sum + (s.attempts ?? 0), 0);
    const minutes = Math.round(totalSec / 60);
    const lines: string[] = [t('parent.weeklySummary.header', { name: profile.name }), ''];

    if (week.length === 0) {
        lines.push(t('parent.weeklySummary.mathEmpty'));
    } else {
        const accuracy = attempts > 0 ? Math.round((correct / attempts) * 100) : 0;
        lines.push(t('parent.weeklySummary.mathLine', { count: week.length, minutes, correct, attempts, accuracy }));
        const { strongest, weakest } = deriveSkillInsights(profile.capabilities);
        if (strongest) lines.push(t('parent.weeklySummary.mathStrongest', { skill: resolveFocusLabel(t, strongest.skillKey, false) }));
        if (weakest && weakest.skillKey !== strongest?.skillKey) {
            lines.push(t('parent.weeklySummary.mathWeakest', { skill: resolveFocusLabel(t, weakest.skillKey, false) }));
        }
    }

    if (prepProgress) {
        const latest = derivePrepMockSummaries(prepProgress)[0];
        const label = (skill: SkillTag): string => (
            opts.prepSkillLabel ? opts.prepSkillLabel(skill) : t('parent.history.focuses.general')
        );
        const weak = weakestPrepTypes(derivePrepTypeProgress(prepProgress), 2).map(w => label(w.skill));
        if (latest || weak.length > 0) {
            lines.push('', t('parent.weeklySummary.prepHeader'));
            if (latest) {
                lines.push(t('parent.weeklySummary.prepLatestMock', {
                    correct: latest.correct, total: latest.total, accuracy: latest.accuracy,
                }));
            }
            if (weak.length > 0) lines.push(t('parent.weeklySummary.prepWeak', { skills: weak.join(', ') }));
        }
    }

    lines.push('', t('parent.weeklySummary.closing'));
    return lines.join('\n');
}

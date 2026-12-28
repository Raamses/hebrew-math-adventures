import { israelDay, shiftDay } from './israelDate';
import { deriveSkillInsights } from './skillAnalysis';
import { getSkillLabel } from './skillFocus';
import {
    derivePrepMockSummaries, derivePrepTypeProgress, weakestPrepTypes,
} from '../features/giftedPrep/engine/progress';
import type { PrepProgressState, SkillTag } from '../features/giftedPrep/types';
import type { UserProfile } from '../types/user';

export interface WeeklySummaryOptions {
    readonly today?: string;
    readonly prepSkillLabel?: (skill: SkillTag) => string;
}

/** WhatsApp-ready plain-text Hebrew summary of the last 7 days (Math sessions + optional Thinking Academy prep). */
export function buildWeeklyParentSummary(
    profile: UserProfile,
    prepProgress: PrepProgressState | null,
    opts: WeeklySummaryOptions = {},
): string {
    const today = opts.today ?? israelDay();
    const startDay = shiftDay(today, -6);
    const week = (profile.sessionHistory ?? []).filter(s => s.date >= startDay && s.date <= today);
    const totalSec = week.reduce((sum, s) => sum + (s.durationSec ?? 0), 0);
    const correct = week.reduce((sum, s) => sum + (s.correct ?? 0), 0);
    const attempts = week.reduce((sum, s) => sum + (s.attempts ?? 0), 0);
    const minutes = Math.round(totalSec / 60);
    const lines: string[] = [`📊 סיכום שבועי של ${profile.name}`, ''];

    if (week.length === 0) {
        lines.push('🧮 חשבון: השבוע עוד לא תרגלנו — מזמינים אתכם להתחיל עם כמה דקות כיף 💛');
    } else {
        const accuracy = attempts > 0 ? Math.round((correct / attempts) * 100) : 0;
        lines.push(`🧮 חשבון: ${week.length} תרגולים, ${minutes} דקות, ${correct}/${attempts} תשובות נכונות (${accuracy}%)`);
        const { strongest, weakest } = deriveSkillInsights(profile.capabilities);
        if (strongest) lines.push(`⭐ החוזק של השבוע: ${getSkillLabel(strongest.skillKey)}`);
        if (weakest && weakest.skillKey !== strongest?.skillKey) {
            lines.push(`🌱 כדאי לחזק: ${getSkillLabel(weakest.skillKey)}`);
        }
    }

    if (prepProgress) {
        const latest = derivePrepMockSummaries(prepProgress)[0];
        const label = (skill: SkillTag): string => (opts.prepSkillLabel ? opts.prepSkillLabel(skill) : skill);
        const weak = weakestPrepTypes(derivePrepTypeProgress(prepProgress), 2).map(w => label(w.skill));
        if (latest || weak.length > 0) {
            lines.push('', '🧠 אקדמיית החשיבה:');
            if (latest) lines.push(`• סימולציה אחרונה: ${latest.correct}/${latest.total} (${latest.accuracy}%)`);
            if (weak.length > 0) lines.push(`• כדאי לתרגל עוד: ${weak.join(', ')}`);
        }
    }

    lines.push('', 'כל הכבוד על ההתמדה! כל תרגול קטן מקדם אותנו 🌟');
    return lines.join('\n');
}

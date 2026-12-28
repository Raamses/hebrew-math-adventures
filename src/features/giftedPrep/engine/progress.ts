import type { PrepAttempt, PrepProgressState, PrepSection, SkillTag } from '../types';
import { SKILL_TAGS } from '../types';
import type { StageBSection } from './mockB';

/** One wrong attempt, as surfaced to the parent/adaptive views. */
export interface PrepMistake {
    readonly itemId: string;
    readonly skill: SkillTag;
    readonly at: number;
    readonly ms: number;
    /** G7.2 snapshot (engine/mistakeDetails.ts); absent on attempts recorded before G7.2. */
    readonly question?: string;
    readonly answer?: string;
    readonly chosen?: string;
}

export interface PrepTypeProgress {
    readonly skill: SkillTag;
    readonly attempts: number;
    readonly correct: number;
    /** correct/attempts rounded to 2 decimals (0..1); null when attempts === 0 */
    readonly accuracy: number | null;
    /** median of `ms` over ALL attempts of this skill; null when attempts === 0 */
    readonly medianMs: number | null;
    /** wrong attempts of this skill, NEWEST first, capped at 10 */
    readonly mistakes: readonly PrepMistake[];
}

const MISTAKES_PER_TYPE_CAP = 10;
const DEFAULT_RECENT_MISTAKES_CAP = 20;

function toMistake(attempt: PrepAttempt): PrepMistake {
    const { itemId, skill, at, ms, question, answer, chosen } = attempt;
    return {
        itemId, skill, at, ms,
        ...(question !== undefined ? { question } : {}),
        ...(answer !== undefined ? { answer } : {}),
        ...(chosen !== undefined ? { chosen } : {}),
    };
}

/** Newest-first mistakes from a chronological attempt list, capped at `cap`. */
function mistakesOf(attempts: readonly PrepAttempt[], cap: number): readonly PrepMistake[] {
    return attempts
        .filter(a => !a.correct)
        .slice()
        .reverse()
        .slice(0, cap)
        .map(toMistake);
}

/** Sorted ascending ms values; odd count -> middle, even -> rounded mean of the two middle values. */
function median(msValues: readonly number[]): number {
    const sorted = [...msValues].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    if (sorted.length % 2 === 1) return sorted[mid];
    return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/** One entry per skill that has attempts>0, in SKILL_TAGS declaration order. */
export function derivePrepTypeProgress(state: PrepProgressState): readonly PrepTypeProgress[] {
    const result: PrepTypeProgress[] = [];
    for (const skill of SKILL_TAGS) {
        const skillAttempts = state.attempts.filter(a => a.skill === skill);
        if (skillAttempts.length === 0) continue;
        const correct = skillAttempts.filter(a => a.correct).length;
        result.push({
            skill,
            attempts: skillAttempts.length,
            correct,
            accuracy: Math.round((correct / skillAttempts.length) * 100) / 100,
            medianMs: median(skillAttempts.map(a => Math.max(0, a.ms))),
            mistakes: mistakesOf(skillAttempts, MISTAKES_PER_TYPE_CAP),
        });
    }
    return result;
}

/** Most recent wrong attempts across all skills, NEWEST first, capped at `max` (default 20). */
export function recentPrepMistakes(
    state: PrepProgressState,
    max: number = DEFAULT_RECENT_MISTAKES_CAP,
): readonly PrepMistake[] {
    return mistakesOf(state.attempts, max);
}

export type PrepSectionGroupId = 'stageA' | StageBSection;

/**
 * B8: the parent-view group of every section. Exhaustive over PrepSection, so a new section fails to compile
 * until it is placed in a group. Key order = SECTION_ORDER then STAGE_B_ORDER (engine/sections.ts;
 * parentProgress.test.tsx checks it). Kept here so the parent panel, which ProfileManager loads eagerly,
 * does not pull the item generators and banks out of the lazy prep chunk.
 */
const SECTION_GROUP: Readonly<Record<PrepSection, PrepSectionGroupId>> = {
    reading: 'stageA', language: 'stageA', math: 'stageA', verbal: 'verbal', quant: 'quant', figural: 'figural',
};
const ALL_SECTIONS = Object.keys(SECTION_GROUP) as readonly PrepSection[];

export const STAGE_A_SECTIONS: readonly PrepSection[] = ALL_SECTIONS.filter(s => SECTION_GROUP[s] === 'stageA');
export const STAGE_B_SECTIONS: readonly StageBSection[] = ALL_SECTIONS.flatMap(s => {
    const group = SECTION_GROUP[s];
    return group === 'stageA' ? [] : [group];
});
const GROUP_IDS: readonly PrepSectionGroupId[] = ['stageA', ...STAGE_B_SECTIONS];

export interface PrepSectionGroup {
    readonly id: PrepSectionGroupId;
    /** derivePrepTypeProgress over this group's attempts only; never empty. */
    readonly rows: readonly PrepTypeProgress[];
}

/**
 * B8 (ADR 2026-12-gifted-prep-stage-b §8): attempts split by `attempt.section`: one Stage-A group
 * (reading / language / math), then one group per Stage-B section in test order. Groups with no attempts are left out.
 */
export function derivePrepSectionGroups(state: PrepProgressState): readonly PrepSectionGroup[] {
    return GROUP_IDS.map((id): PrepSectionGroup => ({
        id, rows: derivePrepTypeProgress({ ...state, attempts: state.attempts.filter(a => SECTION_GROUP[a.section] === id) }),
    })).filter(g => g.rows.length > 0);
}

export interface PrepMockSectionStat {
    readonly section: PrepSection;
    readonly answered: number;
    readonly correct: number;
    readonly total: number;
    /** 0..100 integer */
    readonly accuracy: number;
}

export interface PrepMockSummary {
    readonly at: number;
    readonly track: 'stageA' | 'stageB';
    readonly sections: readonly PrepMockSectionStat[];
    readonly answered: number;
    readonly correct: number;
    readonly total: number;
    readonly skipped: number;
    /** 0..100 integer */
    readonly accuracy: number;
}

export interface PrepTrainingSession {
    readonly id: string;
    readonly at: number;
    readonly section: PrepSection;
    readonly attempts: number;
    readonly correct: number;
    /** 0..100 integer */
    readonly accuracy: number;
    readonly medianMs: number;
}

const pct100 = (correct: number, total: number): number => (total > 0 ? Math.round((correct / total) * 100) : 0);
const isStageBSection = (section: PrepSection): boolean =>
    (STAGE_B_SECTIONS as readonly PrepSection[]).includes(section);

/**
 * PA-1: every completed mock, NEWEST first; sections in ALL_SECTIONS order, empty/zero-total sections left out.
 * A mock with no section of total > 0 is dropped entirely, so it never renders a "0/0 — 0%" card.
 */
export function derivePrepMockSummaries(state: PrepProgressState): readonly PrepMockSummary[] {
    return [...state.mocks]
        .sort((a, b) => b.at - a.at)
        .map((mock): PrepMockSummary => {
            const sections: PrepMockSectionStat[] = [];
            for (const section of ALL_SECTIONS) {
                const entry = mock.sections[section];
                if (entry === undefined || entry.total <= 0) continue;
                sections.push({
                    section,
                    answered: entry.answered,
                    correct: entry.correct,
                    total: entry.total,
                    accuracy: pct100(entry.correct, entry.total),
                });
            }
            const answered = sections.reduce((sum, s) => sum + s.answered, 0);
            const correct = sections.reduce((sum, s) => sum + s.correct, 0);
            const total = sections.reduce((sum, s) => sum + s.total, 0);
            return {
                at: mock.at,
                track: sections.some(s => isStageBSection(s.section)) ? 'stageB' : 'stageA',
                sections,
                answered,
                correct,
                total,
                skipped: Math.max(0, total - answered),
                accuracy: pct100(correct, total),
            };
        })
        .filter(m => m.total > 0);
}

const DEFAULT_SESSION_GAP_MS = 15 * 60 * 1000;
const DEFAULT_SESSIONS_CAP = 20;
/** Longest span before `mock.at` that a mock's answers can sit in (full Stage-A / Stage-B mock plus short pauses). */
const MOCK_ATTEMPT_WINDOW_MS = 90 * 60 * 1000;
/** Tolerance for an answer stamped just after `mock.at` (minor clock skew between the two `Date.now()` calls). */
const MOCK_CLOCK_SLACK_MS = 60 * 1000;

/**
 * F1.1: chronological attempts with every mock-exam answer removed. `PrepAttempt` carries no mock marker
 * (schemaVersion 1), but each `PrepMockResult` is saved when its mock ends and stores, per section, exactly
 * how many questions were answered. Mock answers are recorded with `recordAttempt` during the mock, so they are
 * the newest attempts of that section in the window [mock.at - MOCK_ATTEMPT_WINDOW_MS, mock.at + MOCK_CLOCK_SLACK_MS].
 * Walking mocks oldest first and, per section, consuming exactly `answered` unconsumed attempts NEWEST first
 * from that window removes the mock answers and leaves earlier Learn/practice attempts in place. It only reads
 * data already stored, so it works on every saved log without a schema bump or any change to the exam screens.
 */
function nonMockAttempts(state: PrepProgressState): readonly PrepAttempt[] {
    const attempts = [...state.attempts].sort((a, b) => a.at - b.at);
    const mocks = [...state.mocks].sort((a, b) => a.at - b.at);
    const consumed = new Set<number>();
    for (const m of mocks) {
        for (const sec of ALL_SECTIONS) {
            const entry = m.sections[sec];
            if (!entry || entry.answered <= 0) continue;
            let left = entry.answered;
            for (let i = attempts.length - 1; i >= 0 && left > 0; i--) {
                const a = attempts[i];
                if (consumed.has(i) || a.section !== sec) continue;
                if (a.at > m.at + MOCK_CLOCK_SLACK_MS || a.at < m.at - MOCK_ATTEMPT_WINDOW_MS) continue;
                consumed.add(i);
                left--;
            }
        }
    }
    return attempts.filter((_, i) => !consumed.has(i));
}

/**
 * PA-1: attempts grouped into training sessions: consecutive (chronological) attempts of the same section,
 * each within `gapMs` of the previous one. NEWEST first, capped at `cap`.
 * Mock-exam answers are left out (see `nonMockAttempts`), so a mock appears once, as its mock card, and is never
 * duplicated under "Recent Training Sessions". That match uses only `state.mocks[].sections[].answered` and the
 * attempt timestamps, so it also cleans existing `schemaVersion: 1` logs saved before this fix.
 */
export function derivePrepTrainingSessions(
    state: PrepProgressState,
    gapMs: number = DEFAULT_SESSION_GAP_MS,
    cap: number = DEFAULT_SESSIONS_CAP,
): readonly PrepTrainingSession[] {
    const groups: PrepAttempt[][] = [];
    for (const attempt of nonMockAttempts(state)) {
        const current = groups.at(-1);
        const last = current?.at(-1);
        if (current !== undefined && last !== undefined
            && attempt.section === last.section && attempt.at - last.at <= gapMs) {
            current.push(attempt);
        } else {
            groups.push([attempt]);
        }
    }
    const sessions = groups.map((group): PrepTrainingSession => {
        const first = group[0];
        const lastAttemptAt = group[group.length - 1].at;
        const correct = group.filter(a => a.correct).length;
        return {
            id: `${first.section}-${first.at}`,
            at: lastAttemptAt,
            section: first.section,
            attempts: group.length,
            correct,
            accuracy: pct100(correct, group.length),
            medianMs: median(group.map(a => Math.max(0, a.ms))),
        };
    });
    return sessions.reverse().slice(0, Math.max(0, cap));
}

const DEFAULT_WEAKEST_COUNT = 3;

/**
 * The `count` weakest types for the parent view (G7.2): lowest accuracy first, then slower median,
 * then more attempts. A type at 100% is never "weak", so the list can be shorter than `count`.
 */
export function weakestPrepTypes(
    types: readonly PrepTypeProgress[],
    count: number = DEFAULT_WEAKEST_COUNT,
): readonly PrepTypeProgress[] {
    return types
        .filter(t => t.accuracy !== null && t.accuracy < 1)
        .slice()
        .sort((a, b) => (a.accuracy ?? 0) - (b.accuracy ?? 0)
            || (b.medianMs ?? 0) - (a.medianMs ?? 0)
            || b.attempts - a.attempts)
        .slice(0, count);
}

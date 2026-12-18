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

/**
 * B8 section lists: the same order as SECTION_ORDER / STAGE_B_ORDER in engine/sections.ts (parentProgress.test.tsx
 * checks it). Kept here so the parent panel, which ProfileManager loads eagerly, does not pull the item
 * generators and banks out of the lazy prep chunk.
 */
export const STAGE_A_SECTIONS: readonly PrepSection[] = ['reading', 'language', 'math'];
export const STAGE_B_SECTIONS: readonly StageBSection[] = ['verbal', 'quant', 'figural'];

export type PrepSectionGroupId = 'stageA' | StageBSection;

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
    const groupOf = (id: PrepSectionGroupId, sections: readonly PrepSection[]): PrepSectionGroup => ({
        id, rows: derivePrepTypeProgress({ ...state, attempts: state.attempts.filter(a => sections.includes(a.section)) }),
    });
    return [
        groupOf('stageA', STAGE_A_SECTIONS),
        ...STAGE_B_SECTIONS.map(section => groupOf(section, [section])),
    ].filter(g => g.rows.length > 0);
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

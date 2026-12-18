import type { PrepItem, PrepProgressState, SkillTag } from '../types';
import { NUMBER_SENSE_TAGS, REASONING_TAGS } from './mathMakers';
import type { StageBSection } from './mockB';
import { derivePrepTypeProgress } from './progress';
import { type Rng } from './prng';
import { getSectionBuilder } from './sections';

/**
 * B8 Stage-B adaptive learning selector (ADR vault/decisions/2026-12-gifted-prep-stage-b.md §8).
 * The section's own builder draws a candidate pool (so the repetition guard, the bag deck and the slot mix
 * stay the builder's); the session then takes STAGE_B_FLOOR item per type present in the pool and spends
 * the remaining slots on a weighted draw toward weak or unpracticed types. Weakness reads only that
 * section's attempts, so quant practice never moves the verbal or figural mix. `adaptive.ts` (Stage-A math) is unchanged.
 */

export const STAGE_B_FLOOR = 1;
/** Candidate pool size per session slot: enough of every type for the weighted extras. */
export const POOL_FACTOR = 3;

const QUANT_TYPE: Readonly<Partial<Record<SkillTag, string>>> = {
    'number-pattern': 'series',
    add: 'arithmetic', sub: 'arithmetic', 'missing-number': 'arithmetic',
    'word-problem': 'word',
    'picture-puzzle': 'picture',
    ...Object.fromEntries(NUMBER_SENSE_TAGS.filter(t => t !== 'number-pattern').map(t => [t, 'number-sense'])),
    ...Object.fromEntries(REASONING_TAGS.map(t => [t, 'reasoning'])),
};

/** The type an item counts toward: quant groups its many skills into the slot families; verbal and figural use the skill. */
export function stageBTypeOf(section: StageBSection, skill: SkillTag): string {
    return (section === 'quant' ? QUANT_TYPE[skill] : undefined) ?? skill;
}

/** Only this section's attempts (B8: Stage-A and other Stage-B sections never feed the weights). */
export function sectionState(state: PrepProgressState, section: StageBSection): PrepProgressState {
    return { ...state, attempts: state.attempts.filter(a => a.section === section) };
}

/**
 * 1 + weakness of a type; weakness = max over its skills (those in the pool and those practiced in this
 * section) of 1 - accuracy, 0.5 for a skill with no attempts here. Always in [1, 2].
 */
export function stageBTypeWeight(
    section: StageBSection, state: PrepProgressState, type: string, poolSkills: readonly SkillTag[] = [],
): number {
    const rows = derivePrepTypeProgress(sectionState(state, section));
    const members = new Set<SkillTag>([...poolSkills, ...rows.map(r => r.skill)]
        .filter(skill => stageBTypeOf(section, skill) === type));
    const weakness = [...members].map(skill => {
        const accuracy = rows.find(r => r.skill === skill)?.accuracy ?? null;
        return accuracy == null ? 0.5 : 1 - accuracy;
    });
    return 1 + (weakness.length === 0 ? 0.5 : Math.max(...weakness));
}

/**
 * Per type (types in pool order): STAGE_B_FLOOR each, then the remaining slots by weighted draw with
 * replacement, never past what the pool holds of a type. At most `count` draws, so it always ends.
 */
export function stageBTypeCounts(
    rng: Rng, weights: readonly number[], capacity: readonly number[], count: number,
): number[] {
    const counts = weights.map((_, i) => (i < count ? Math.min(STAGE_B_FLOOR, capacity[i]) : 0));
    for (let left = count - counts.reduce((sum, n) => sum + n, 0); left > 0; left--) {
        const live = weights.map((w, i) => (counts[i] < capacity[i] ? w : 0));
        const total = live.reduce((sum, w) => sum + w, 0);
        if (total <= 0) break;
        let r = rng() * total;
        let idx = 0;
        for (let i = 0; i < live.length; i++) {
            if (live[i] <= 0) continue;
            idx = i;
            r -= live[i];
            if (r <= 0) break;
        }
        counts[idx] += 1;
    }
    return counts;
}

/** `n` items spread evenly over a type's candidates, so a procedural type keeps its easy-to-hard spread. */
const spread = <T>(list: readonly T[], n: number): T[] =>
    Array.from({ length: n }, (_, k) => list[Math.floor((k * list.length) / n)]);

/**
 * One Stage-B learning session of `count` items (fewer only when the section's pool is smaller), easy to hard.
 * `verbal` keeps the `seen` filter: when the bank has `count` unseen items, seen ones are not drawn at all.
 */
export function buildAdaptiveB(
    section: StageBSection, state: PrepProgressState, rng: Rng, count: number,
): PrepItem[] {
    const builder = getSectionBuilder(section);
    if (!builder || count <= 0) return [];
    const seen = new Set(state.seenIds);
    let pool = builder(rng, count * POOL_FACTOR, seen);
    if (section === 'verbal') {
        const fresh = pool.filter(item => !seen.has(item.id));
        if (fresh.length >= count) pool = fresh;
    }
    const byType = new Map<string, number[]>();
    pool.forEach((item, i) => {
        const type = stageBTypeOf(section, item.skill);
        byType.set(type, [...(byType.get(type) ?? []), i]);
    });
    const types = [...byType.keys()];
    const poolSkills = pool.map(item => item.skill);
    const weights = types.map(type => stageBTypeWeight(section, state, type, poolSkills));
    const capacity = types.map(type => byType.get(type)?.length ?? 0);
    const counts = stageBTypeCounts(rng, weights, capacity, count);

    const picked = new Set<number>();
    types.forEach((type, t) => {
        const indices = byType.get(type) ?? [];
        const chosen = section === 'verbal' ? indices.slice(0, counts[t]) : spread(indices, counts[t]);
        chosen.forEach(i => picked.add(i));
    });
    // a short pool (capacity ran out): top up in pool order
    for (let i = 0; i < pool.length && picked.size < count; i++) picked.add(i);
    return [...picked]
        .sort((a, b) => pool[a].difficulty - pool[b].difficulty || a - b)
        .map(i => pool[i]);
}

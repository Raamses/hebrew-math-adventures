import type { Difficulty, PrepItem, PrepProgressState, SkillTag } from '../types';
import { exerciseItem, missingItem, wordItem } from './arithmetic';
import { figuralItem, type FiguralFamily } from './figuralBuild';
import { balanceItem } from './mathCompare';
import { NUMBER_SENSE_MAKERS, NUMBER_SENSE_TAGS, REASONING_MAKERS, REASONING_TAGS } from './mathMakers';
import { storyItem } from './mathWorld';
import type { StageBSection } from './mockB';
import { numberSeriesV2Item } from './numberSeries';
import { numberPictureItem } from './pictures';
import { derivePrepTypeProgress } from './progress';
import { shuffled, type Rng } from './prng';
import { buildGuarded, getSectionBuilder } from './sections';

/**
 * B8 Stage-B adaptive learning selector (ADR vault/decisions/2026-12-gifted-prep-stage-b.md §8).
 * Per-type counts are STAGE_B_FLOOR item per type, then the remaining slots by a weighted draw toward weak or
 * unpracticed types. Weakness reads only that section's attempts, so quant practice never moves the verbal or
 * figural mix. `quant` and `figural` replace their builders' fixed slot mix with that per-type plan (shuffled
 * across the session) and build through `buildGuarded`, the `adaptive.ts` pattern, so each session keeps the
 * difficultyAt curve (easy to hard) and the repetition guard (no itemNumbers shared with the previous 3 items,
 * no repeated stemKey, retried up to buildGuarded's MAX_TRIES). `verbal` draws a candidate pool of
 * `count * POOL_FACTOR` from the shared bank, keeps the `seenIds` filter, picks per type from it and sorts by
 * difficulty. `adaptive.ts` (Stage-A math) is unchanged.
 */

export const STAGE_B_FLOOR = 1;
/** Verbal candidate pool size per session slot: enough of every type for the weighted extras. */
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

type Maker = (seed: number, difficulty: Difficulty) => PrepItem;
const pickBy = (list: readonly Maker[]): Maker => (seed, d) => list[seed % list.length](seed, d);
const asQuant = (make: Maker): Maker => (seed, d) => ({ ...make(seed, d), section: 'quant' });

/** One maker per type; each type name equals stageBTypeOf of the items it makes (makers as in sections.ts QUANT_SLOTS). */
const QUANT_FAMILIES: readonly (readonly [string, Maker])[] = [
    ['series', numberSeriesV2Item],
    ['arithmetic', pickBy([exerciseItem, missingItem, balanceItem])],
    ['word', pickBy([wordItem, storyItem])],
    ['picture', numberPictureItem],
    ['number-sense', pickBy(NUMBER_SENSE_TAGS.filter(t => t !== 'number-pattern').map(t => NUMBER_SENSE_MAKERS[t]))],
    ['reasoning', pickBy(REASONING_TAGS.map(t => REASONING_MAKERS[t]))],
];
const QUANT_MAKERS: ReadonlyMap<string, Maker> = new Map(QUANT_FAMILIES.map(([type, make]): [string, Maker] => [type, asQuant(make)]));

const FIGURAL_FAMILIES: readonly FiguralFamily[] = ['series', 'matrix', 'odd', 'analogy'];
const FIGURAL_MAKERS: ReadonlyMap<string, Maker> = new Map(FIGURAL_FAMILIES.map((family): [string, Maker] =>
    [`figure-${family}`, (seed, d) => figuralItem(seed, d, family)]));

const PROCEDURAL: Readonly<Partial<Record<StageBSection, ReadonlyMap<string, Maker>>>> = {
    quant: QUANT_MAKERS,
    figural: FIGURAL_MAKERS,
};

/** Only this section's attempts (B8: Stage-A and other Stage-B sections never feed the weights). */
function sectionState(state: PrepProgressState, section: StageBSection): PrepProgressState {
    return { ...state, attempts: state.attempts.filter(a => a.section === section) };
}

/**
 * 1 + weakness of a type; weakness = 1 - attempt-weighted accuracy over the type's practiced skills in this
 * section (total correct / total attempts), 0.5 when none of them has an attempt here. Always in [1, 2], so one
 * slip in a 15-skill family (quant `reasoning`) moves it only by that slip's share of the family's attempts.
 */
export function stageBTypeWeight(section: StageBSection, state: PrepProgressState, type: string): number {
    const rows = derivePrepTypeProgress(sectionState(state, section)).filter(r => stageBTypeOf(section, r.skill) === type);
    const attempts = rows.reduce((sum, r) => sum + r.attempts, 0);
    const correct = rows.reduce((sum, r) => sum + r.correct, 0);
    return 1 + (attempts === 0 ? 0.5 : 1 - correct / attempts);
}

/**
 * Per type: STAGE_B_FLOOR each, then the remaining slots by weighted draw with replacement, never past a
 * type's capacity. At most `count` draws, so it always ends.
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

/** Procedural sections: weighted per-type plan, shuffled, then built item by item through buildGuarded. */
function buildProcedural(
    section: StageBSection, makers: ReadonlyMap<string, Maker>, state: PrepProgressState, rng: Rng, count: number,
): PrepItem[] {
    const entries = [...makers];
    const weights = entries.map(([type]) => stageBTypeWeight(section, state, type));
    const counts = stageBTypeCounts(rng, weights, entries.map(() => count), count);
    const plan = shuffled(rng, entries.flatMap(([, make], t) => Array.from({ length: counts[t] }, () => make)));
    return buildGuarded(rng, plan.length, (seed, difficulty, i) => plan[i](seed, difficulty));
}

/** Verbal: weighted per-type pick from a bank pool (pool order within a type), topped up if short, easy to hard. */
function buildFromBank(section: StageBSection, state: PrepProgressState, rng: Rng, count: number): PrepItem[] {
    const builder = getSectionBuilder(section);
    if (!builder) return [];
    const seen = new Set(state.seenIds);
    let pool = builder(rng, count * POOL_FACTOR, seen);
    const unseen = pool.filter(item => !seen.has(item.id));
    if (unseen.length >= count) pool = unseen;
    const poolType = pool.map(item => stageBTypeOf(section, item.skill));
    const types = [...new Set(poolType)];
    const weights = types.map(type => stageBTypeWeight(section, state, type));
    const capacity = types.map(type => poolType.filter(t => t === type).length);
    const counts = stageBTypeCounts(rng, weights, capacity, count);
    const picked = types.flatMap((type, t) => pool.map((_, i) => i).filter(i => poolType[i] === type).slice(0, counts[t]));
    const chosen = new Set(picked);
    for (let i = 0; i < pool.length && chosen.size < count; i++) chosen.add(i);
    return [...chosen].map(i => pool[i]).sort((a, b) => a.difficulty - b.difficulty);
}

/**
 * One Stage-B learning session of `count` items (verbal: fewer only when the bank pool is smaller), easy to hard.
 * `verbal` keeps the `seen` filter: when the bank has `count` unseen items, seen ones are not drawn at all.
 */
export function buildAdaptiveB(
    section: StageBSection, state: PrepProgressState, rng: Rng, count: number,
): PrepItem[] {
    if (count <= 0) return [];
    const makers = PROCEDURAL[section];
    return makers ? buildProcedural(section, makers, state, rng, count) : buildFromBank(section, state, rng, count);
}

import { CURRICULUM } from '../data/learningPath';
import type { SagaProgress } from '../types/learningPath';
import type { GameConfig } from '../engines/bubble/types';
import { BUBBLE_ENGINE_CONFIG } from './worldConfig';

export const YOUNG_LEARNER_MAX_AGE = 6;

/** Single source of truth for the young-learner age band (default 8 when unknown). */
export const isYoungLearner = (profile?: { age?: number } | null): boolean =>
    (profile?.age ?? 8) <= YOUNG_LEARNER_MAX_AGE;

export const YOUNG_LEARNER_SPEED_FACTOR = 0.65;
export const YOUNG_LEARNER_MAX_ON_SCREEN_CAP = 14;
const YOUNG_LEARNER_MIN_DISTRACTOR_RATIO = 0.4;

/**
 * Derives a calmer bubble config from one residency model so slower bubbles
 * keep steady-state target throughput without crowding lanes or expiring mid-flight.
 */
export const getYoungLearnerBubbleConfig = (config: GameConfig): GameConfig => {
    if (!Number.isFinite(config.maxOnScreen) || config.maxOnScreen <= 0) {
        return config;
    }
    const baseRatio =
        Number.isFinite(config.distractorRatio) && config.distractorRatio >= 0
            ? config.distractorRatio
            : 1;
    const residencyScale = 1 / YOUNG_LEARNER_SPEED_FACTOR;
    const maxOnScreen = Math.min(config.maxOnScreen + 2, YOUNG_LEARNER_MAX_ON_SCREEN_CAP);
    const targetRatio =
        ((maxOnScreen / config.maxOnScreen) * YOUNG_LEARNER_SPEED_FACTOR * (1 + baseRatio)) - 1;
    const distractorRatio = Math.max(
        YOUNG_LEARNER_MIN_DISTRACTOR_RATIO,
        Math.floor(targetRatio * 100) / 100
    );
    return {
        ...config,
        maxOnScreen,
        distractorRatio,
        targetLifespanMs: Math.ceil(
            (config.targetLifespanMs ?? BUBBLE_ENGINE_CONFIG.TARGET_LIFESPAN_MS) * residencyScale
        ),
        distractorLifespanMs: Math.ceil(
            (config.distractorLifespanMs ?? BUBBLE_ENGINE_CONFIG.DISTRACTOR_LIFESPAN_MS) * residencyScale
        ),
    };
};

/**
 * Determines the recommended starting unit ID based on the child's age.
 * Mapped to Common Core / International standards.
 */
export const getRecommendedStartingUnit = (age: number): string => {
    if (age < 5) return 'unit_1'; // Pre-K: Counting, Simple Sums
    if (age <= 6) return 'unit_2'; // K-1: Sums to 20, Subtraction
    if (age <= 8) return 'unit_3'; // 2nd-3rd: Multiplication, Tens
    return 'unit_4'; // 9+: Division, Larger Ops
};

/**
 * Generates the initial progress state for a new user based on their age.
 * "Unlocks" previous units so they can play them if they want, but focuses
 * them on the age-appropriate unit.
 */
export const getInitialProgress = (age: number): SagaProgress => {
    const progress: SagaProgress = {};
    const startingUnitId = getRecommendedStartingUnit(age);

    // Find the index of the starting unit
    const startingUnitIndex = CURRICULUM.findIndex(u => u.id === startingUnitId);

    // Safety check: if unit not found, default to 0
    const targetIndex = startingUnitIndex === -1 ? 0 : startingUnitIndex;

    // Unlock all units up to and including the target unit
    // We do this by unlocking the FIRST node of each unit
    for (let i = 0; i <= targetIndex; i++) {
        const unit = CURRICULUM[i];
        if (unit.nodes.length > 0) {
            const firstNodeId = unit.nodes[0].id;

            // Mark as unlocked
            progress[firstNodeId] = {
                stars: 0,
                isLocked: false,
                mistakes: 0
            };
        }
    }

    return progress;
};

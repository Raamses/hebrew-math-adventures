'use client';
import { useState } from 'react';
import type { PrepItem, PrepSection } from '../types';
import { buildAdaptiveMath } from '../engine/adaptive';
import { buildAdaptiveB } from '../engine/adaptiveB';
import type { StageBSection } from '../engine/mockB';
import { finishOnMedium, getSectionBuilder, STAGE_B_ORDER } from '../engine/sections';
import { mulberry32, newSeed } from '../engine/prng';
import { usePrepProgress } from '../context/PrepProgressContext';
import { LearnSession } from './LearnSession';

/** Learning sessions are short: 10–12 items (plan §3); math is adaptive and slightly longer (G7.3). */
export const LEARN_COUNT = 12;

interface LearnRouteProps {
    readonly section: PrepSection;
    readonly onAgain: () => void;
    readonly onExit: () => void;
}

/** F1.7: derived from STAGE_B_ORDER, so a new Stage-B section is routed to buildAdaptiveB without editing this file. */
const isStageB = (section: PrepSection): section is StageBSection => STAGE_B_ORDER.includes(section);

/**
 * Builds one session's items once (fresh crypto seed per run), then hands them to the player.
 * Math (G7.3) and the Stage-B sections (B8, engine/adaptiveB.ts) are adaptive; reading and language are not.
 * Every session ends on a medium item when possible (finishOnMedium).
 * After completion, missed items can be re-run in a clean same-sitting review pass (keyed remount, `isReview`).
 */
export function LearnRoute({ section, onAgain, onExit }: LearnRouteProps) {
    const { progress } = usePrepProgress();
    const buildLearnItems = (): readonly PrepItem[] => {
        if (section === 'math') return finishOnMedium(buildAdaptiveMath(mulberry32(newSeed()), progress));
        if (isStageB(section)) return finishOnMedium(buildAdaptiveB(section, progress, mulberry32(newSeed()), LEARN_COUNT));
        const build = getSectionBuilder(section);
        return finishOnMedium(build ? build(mulberry32(newSeed()), LEARN_COUNT, new Set(progress.seenIds)) : []);
    };
    // Changing `key` remounts LearnSession: fresh session state for the "review mistakes" round, no reset effects
    const [session, setSession] = useState<{ readonly key: number; readonly items: readonly PrepItem[] }>(() => ({
        key: 0,
        items: buildLearnItems(),
    }));
    return (
        <LearnSession
            key={session.key}
            section={section}
            items={session.items}
            onAgain={onAgain}
            onExit={onExit}
            isReview={session.key > 0}
            onReviewMistakes={missed => setSession(prev => ({ key: prev.key + 1, items: missed }))}
        />
    );
}

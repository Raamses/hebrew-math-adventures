'use client';
import { useState } from 'react';
import type { PrepItem, PrepSection } from '../types';
import { buildAdaptiveMath } from '../engine/adaptive';
import { buildAdaptiveB } from '../engine/adaptiveB';
import type { StageBSection } from '../engine/mockB';
import { getSectionBuilder, STAGE_B_ORDER } from '../engine/sections';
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

/** Swap a trailing hardest (d3) item with the last medium (d2) item so Learn ends on a confident note. */
export function finishOnMedium(items: readonly PrepItem[]): readonly PrepItem[] {
    if (items.length < 2 || items[items.length - 1].difficulty !== 3) return items;
    let swapIdx = -1;
    for (let i = items.length - 2; i >= 0; i--) {
        if (items[i].difficulty === 2) {
            swapIdx = i;
            break;
        }
    }
    if (swapIdx === -1) return items;
    const next = [...items];
    [next[swapIdx], next[next.length - 1]] = [next[next.length - 1], next[swapIdx]];
    return next;
}

/**
 * Builds one session's items once (fresh crypto seed per run), then hands them to the player.
 * Math (G7.3) and the Stage-B sections (B8, engine/adaptiveB.ts) are adaptive; reading and language are not.
 * Every session ends on a medium item when possible (finishOnMedium).
 */
export function LearnRoute({ section, onAgain, onExit }: LearnRouteProps) {
    const { progress } = usePrepProgress();
    const [items] = useState<readonly PrepItem[]>(() => {
        if (section === 'math') return finishOnMedium(buildAdaptiveMath(mulberry32(newSeed()), progress));
        if (isStageB(section)) return finishOnMedium(buildAdaptiveB(section, progress, mulberry32(newSeed()), LEARN_COUNT));
        const build = getSectionBuilder(section);
        return finishOnMedium(build ? build(mulberry32(newSeed()), LEARN_COUNT, new Set(progress.seenIds)) : []);
    });
    return <LearnSession section={section} items={items} onAgain={onAgain} onExit={onExit} />;
}

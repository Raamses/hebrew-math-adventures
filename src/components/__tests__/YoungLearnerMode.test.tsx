// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { BubbleEntity, GameConfig, IGameBehavior } from '../../engines/bubble/types';
import type { useGameEngine } from '../../engines/bubble/useGameEngine';
import type { useProfile } from '../../context/ProfileContext';
import type { useQuest } from '../../context/QuestContext';
import type { useSoundManager } from '../../hooks/useSoundManager';
import type { useAnalytics } from '../../hooks/useAnalytics';

// W2.8b: age <= 6 gets gentle (slower) bubbles and a larger touch number input.
type EngineReturn = ReturnType<typeof useGameEngine>;
const holder = vi.hoisted(() => ({
    age: null as number | null,
    throws: false,
    engine: null as EngineReturn | null,
}));

vi.mock('../../context/ProfileContext', () => ({
    useProfile: (): ReturnType<typeof useProfile> => {
        if (holder.throws) throw new Error('useProfile must be used within a ProfileProvider');
        const profile = holder.age === null ? null : { age: holder.age };
        return { profile, updateProfile: vi.fn(), recordSession: vi.fn() } as unknown as ReturnType<typeof useProfile>;
    },
}));
vi.mock('../../context/QuestContext', () => ({
    useQuest: (): ReturnType<typeof useQuest> => ({ recordQuestEvent: vi.fn() }) as unknown as ReturnType<typeof useQuest>,
}));
vi.mock('../../hooks/useSoundManager', () => ({
    useSoundManager: (): ReturnType<typeof useSoundManager> => ({
        playFrenzy: vi.fn(), playStreak: vi.fn(), playLevelUp: vi.fn(), playMilestone: vi.fn(), playWrong: vi.fn(), vibrate: vi.fn(),
    }) as unknown as ReturnType<typeof useSoundManager>,
}));
vi.mock('../../hooks/useAnalytics', () => ({
    useAnalytics: (): ReturnType<typeof useAnalytics> => ({ logEvent: vi.fn() }) as unknown as ReturnType<typeof useAnalytics>,
}));
vi.mock('../../engines/bubble/useGameEngine', () => ({ useGameEngine: () => holder.engine }));
vi.mock('../SettingsMenu', () => ({ SettingsMenu: () => null }));
vi.mock('../SessionProgressBar', () => ({ SessionProgressBar: () => null }));
vi.mock('../games/FrenzyOverlay', () => ({ FrenzyOverlay: () => null }));
vi.mock('../games/LevelUpBanner', () => ({ LevelUpBanner: () => null }));
vi.mock('../sensory/Explosion', () => ({ Explosion: () => null }));
vi.mock('../sensory/Bubble', () => ({
    Bubble: (props: { speedMultiplier?: number }) => <div data-testid="bubble-spy" data-speed={String(props.speedMultiplier)} />,
}));

import { NumberInput } from '../math-card/NumberInput';
import { BubbleGameContainer } from '../games/BubbleGameContainer';

const setProfile = (age: number | null, throws = false): void => { holder.age = age; holder.throws = throws; };
const entity: BubbleEntity<number> = {
    id: 'b1', x: 50, y: 0, content: 5, internalValue: 5, velocity: 1, variant: 'medium', isPopped: false, createdAt: 0,
};
const config: GameConfig = {
    modeName: 'test', spawnIntervalMs: 1000, maxOnScreen: 5, distractorRatio: 1, baseVelocity: 1,
    winCondition: { type: 'endless', value: 0 }, failCondition: { type: 'timer_zero' },
    difficultyScale: 'linear', levelMultiplier: 1, theme: 'space', vfxEnabled: false,
};
const behavior: IGameBehavior = {
    generateNext: () => ({}), validate: () => true, initializeLevel: () => undefined, regenerateProblem: () => undefined,
    getInstructionKey: () => ({ key: 'bubble.popNumber', params: { number: 5 } }),
};
const setEngine = (): void => {
    holder.engine = {
        gameState: { score: 0, combo: 0, strikes: 0, targetsPopped: 0, timeLeft: 45, isGameOver: false, isVictory: false, isFrenzy: false, powerUpState: null },
        entities: [entity], handlePop: vi.fn(), handleOffScreen: vi.fn(), getEffectiveSpeedMultiplier: () => 1,
        isDoublePointsActive: () => false, spawnBoss: vi.fn(), bossOnScreen: false,
        sessionLevelRefForBoss: { current: 1 }, updateBossTarget: vi.fn(), mergeEvents: [],
        fusionState: { fusionStreak: 0, maxFusionStreak: 0, fusionBubblesSpawned: 0, totalMerges: 0, totalMergePoints: 0, fusionBubbleActive: false },
    };
};
const renderInput = (largeTouch?: boolean): HTMLElement => {
    render(<NumberInput value="" onChange={vi.fn()} largeTouch={largeTouch} />);
    return screen.getByTestId('math-input');
};
const renderGame = (): HTMLElement =>
    render(<BubbleGameContainer config={config} behavior={behavior} onComplete={vi.fn()} />).container;

describe('W2.8b NumberInput large touch', () => {
    it.each([5, 6])('age %i gets the large touch input', (age) => {
        setProfile(age);
        const input = renderInput();
        expect(input).toHaveAttribute('data-large-touch', 'true');
        for (const cls of ['w-24', 'sm:w-28', 'text-3xl']) expect(input.className).toContain(cls);
    });

    it.each<[string, number | null]>([['age 7', 7], ['no profile', null]])('%s keeps the standard size', (_label, age) => {
        setProfile(age);
        const input = renderInput();
        expect(input).not.toHaveAttribute('data-large-touch');
        expect(input.className).toContain('w-16');
    });

    it('explicit largeTouch={true} overrides age 8', () => {
        setProfile(8);
        expect(renderInput(true)).toHaveAttribute('data-large-touch', 'true');
    });
    it('explicit largeTouch={false} overrides age 5', () => {
        setProfile(5);
        expect(renderInput(false)).not.toHaveAttribute('data-large-touch');
    });
    it('falls back to standard size without ProfileProvider', () => {
        setProfile(5, true);
        expect(renderInput()).not.toHaveAttribute('data-large-touch');
    });
});

describe('W2.8b BubbleGameContainer gentle mode', () => {
    beforeEach(setEngine);

    it.each<[number, string | null, string]>([[5, 'true', '0.55'], [8, null, '1']])('age %i: gentle-mode=%s, speed=%s', (age, gentle, speed) => {
        setProfile(age);
        expect(renderGame().firstElementChild?.getAttribute('data-gentle-mode') ?? null).toBe(gentle);
        expect(screen.getByTestId('bubble-spy')).toHaveAttribute('data-speed', speed);
    });
});

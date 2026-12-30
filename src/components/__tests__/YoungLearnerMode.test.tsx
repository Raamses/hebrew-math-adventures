// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { BubbleEntity, GameConfig, IGameBehavior } from '../../engines/bubble/types';
import type { useGameEngine } from '../../engines/bubble/useGameEngine';
import type { useProfile } from '../../context/ProfileContext';
import type { useQuest } from '../../context/QuestContext';
import type { useSoundManager } from '../../hooks/useSoundManager';
import type { useAnalytics } from '../../hooks/useAnalytics';
import type { ArithmeticProblem, SeriesProblem } from '../../lib/gameLogic';

type EngineReturn = ReturnType<typeof useGameEngine>;
const holder = vi.hoisted(() => ({
    age: null as number | null,
    throws: false,
    engine: null as EngineReturn | null,
    lastConfig: null as GameConfig | null,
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
vi.mock('../../engines/bubble/useGameEngine', () => ({
    useGameEngine: (cfg: GameConfig): EngineReturn | null => { holder.lastConfig = cfg; return holder.engine; },
}));
vi.mock('../SettingsMenu', () => ({ SettingsMenu: () => null }));
vi.mock('../SessionProgressBar', () => ({ SessionProgressBar: () => null }));
vi.mock('../games/FrenzyOverlay', () => ({ FrenzyOverlay: () => null }));
vi.mock('../games/LevelUpBanner', () => ({ LevelUpBanner: () => null }));
vi.mock('../sensory/Explosion', () => ({ Explosion: () => null }));
vi.mock('../sensory/Bubble', () => ({
    Bubble: (props: { speedMultiplier?: number }) => <div data-testid="bubble-spy" data-speed={String(props.speedMultiplier)} />,
}));

import { NumberInput } from '../math-card/NumberInput';
import { ArithmeticView } from '../math-card/ArithmeticView';
import { SeriesView } from '../math-card/SeriesView';
import { BubbleGameContainer } from '../games/BubbleGameContainer';
import { getYoungLearnerBubbleConfig, isYoungLearner, YOUNG_LEARNER_SPEED_FACTOR } from '../../lib/progression';

const setProfile = (age: number | null, throws = false): void => { holder.age = age; holder.throws = throws; };
const entity: BubbleEntity<number> = {
    id: 'b1', x: 50, y: 0, content: 5, internalValue: 5, velocity: 1, variant: 'medium', isPopped: false, createdAt: 0,
};
const config: GameConfig = {
    modeName: 'test', spawnIntervalMs: 1000, maxOnScreen: 8, distractorRatio: 1, baseVelocity: 1,
    winCondition: { type: 'endless', value: 0 }, failCondition: { type: 'timer_zero' },
    difficultyScale: 'linear', levelMultiplier: 1, theme: 'space', vfxEnabled: false,
};
const behavior: IGameBehavior = {
    generateNext: () => ({}), validate: () => true, initializeLevel: () => undefined, regenerateProblem: () => undefined,
    getInstructionKey: () => ({ key: 'bubble.popNumber', params: { number: 5 } }),
};
const arithmetic: ArithmeticProblem = { type: 'arithmetic', id: 'a1', answer: 5, num1: 2, num2: 3, operator: '+', missing: 'answer' };
const series: SeriesProblem = { type: 'series', id: 's1', answer: 8, sequence: [2, 4, 6, null], missingIndex: 3, rule: '+2' };
const setEngine = (): void => {
    holder.lastConfig = null;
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
const renderSeries = (): HTMLElement => {
    render(<SeriesView problem={series} answer="" setAnswer={vi.fn()} />);
    return screen.getByTestId('math-input');
};

describe('W2.8b isYoungLearner', () => {
    it('ages 5/6 are young; 7, 8, null, undefined are not', () => {
        for (const age of [5, 6]) expect(isYoungLearner({ age })).toBe(true);
        for (const p of [{ age: 7 }, { age: 8 }, null, undefined]) expect(isYoungLearner(p)).toBe(false);
    });
});

describe('W2.8b getYoungLearnerBubbleConfig', () => {
    it.each([8, 10])('maxOnScreen=%i keeps steady-state throughput and spawn interval', (maxOnScreen) => {
        const base: GameConfig = { ...config, maxOnScreen };
        const scaled = getYoungLearnerBubbleConfig(base);
        expect(scaled.maxOnScreen * YOUNG_LEARNER_SPEED_FACTOR).toBeGreaterThanOrEqual(base.maxOnScreen);
        expect(scaled.spawnIntervalMs).toBe(base.spawnIntervalMs);
    });
});

describe('W2.8b NumberInput large touch', () => {
    it.each([5, 6])('age %i gets the large touch input', (age) => {
        setProfile(age);
        const input = renderInput();
        expect(input).toHaveAttribute('data-large-touch', 'true');
        for (const cls of ['w-24', 'sm:w-28', 'text-4xl', 'sm:text-6xl']) expect(input.className).toContain(cls);
        expect(input.className).not.toContain('text-3xl');
    });

    it.each<[string, number | null]>([['age 7', 7], ['no profile', null]])('%s keeps the standard size', (_label, age) => {
        setProfile(age);
        const input = renderInput();
        expect(input).not.toHaveAttribute('data-large-touch');
        expect(input.className).toContain('w-16');
    });

    it.each<[number, boolean]>([[8, true], [5, false]])('explicit largeTouch overrides age %i', (age, forced) => {
        setProfile(age);
        const input = renderInput(forced);
        if (forced) expect(input).toHaveAttribute('data-large-touch', 'true');
        else expect(input).not.toHaveAttribute('data-large-touch');
    });
    it('falls back to standard size without ProfileProvider', () => {
        setProfile(5, true);
        expect(renderInput()).not.toHaveAttribute('data-large-touch');
    });
});

describe('W2.8b ArithmeticView / SeriesView', () => {
    it('ArithmeticView: age 5 input digits are larger than the equation text', () => {
        setProfile(5);
        render(<ArithmeticView problem={arithmetic} answer="" setAnswer={vi.fn()} wrongAttempts={0} />);
        const input = screen.getByTestId('math-input');
        for (const cls of ['text-4xl', 'sm:text-6xl']) expect(input.className).toContain(cls);
    });

    it('SeriesView: age 5 uses larger digits and a wider slot', () => {
        setProfile(5);
        const input = renderSeries();
        for (const cls of ['text-2xl', 'sm:text-5xl']) expect(input.className).toContain(cls);
        for (const cls of ['text-lg', 'sm:text-4xl']) expect(input.className).not.toContain(cls);
        expect(input.parentElement?.className).toContain('max-w-[7.5rem]');
    });

    it('SeriesView: age 8 keeps the standard sizing', () => {
        setProfile(8);
        const input = renderSeries();
        for (const cls of ['text-lg', 'sm:text-4xl']) expect(input.className).toContain(cls);
        expect(input.parentElement?.className).toContain('max-w-[6rem]');
    });
});

describe('W2.8b BubbleGameContainer gentle mode', () => {
    beforeEach(setEngine);

    it.each([5, 6])('age %i: slower bubbles, scaled capacity, no test-only attribute', (age) => {
        setProfile(age);
        const container = renderGame();
        expect(screen.getByTestId('bubble-spy')).toHaveAttribute('data-speed', '0.55');
        expect(holder.lastConfig?.maxOnScreen).toBe(Math.ceil(8 / 0.55));
        expect(container.firstElementChild).not.toHaveAttribute('data-gentle-mode');
    });

    it.each([7, 8])('age %i: normal speed and capacity', (age) => {
        setProfile(age);
        renderGame();
        expect(screen.getByTestId('bubble-spy')).toHaveAttribute('data-speed', '1');
        expect(holder.lastConfig?.maxOnScreen).toBe(8);
    });
});

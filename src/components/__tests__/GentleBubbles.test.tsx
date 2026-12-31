import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import '../../i18n';
import type { BubbleEntity, GameConfig, GameState, IGameBehavior } from '../../engines/bubble/types';
import type { useGameEngine } from '../../engines/bubble/useGameEngine';
import {
    getYoungLearnerBubbleConfig,
    YOUNG_LEARNER_SPEED_FACTOR,
    YOUNG_LEARNER_MAX_ON_SCREEN_CAP,
} from '../../lib/progression';
import { BUBBLE_ENGINE_CONFIG } from '../../lib/worldConfig';

// W2.8c: gentle bubbles for age <= 6 (slower fall, calibrated residency + density).
type EngineReturn = ReturnType<typeof useGameEngine>;

const holder = vi.hoisted(() => ({
    engine: null as EngineReturn | null,
    age: 5,
    lastConfig: null as GameConfig | null,
    configs: [] as GameConfig[],
}));

vi.mock('../../engines/bubble/useGameEngine', () => ({
    useGameEngine: (cfg: GameConfig): EngineReturn | null => {
        holder.lastConfig = cfg;
        holder.configs.push(cfg);
        return holder.engine;
    },
}));
vi.mock('../../context/ProfileContext', () => ({
    useProfile: () => ({ profile: { id: 'p1', age: holder.age }, updateProfile: vi.fn(), recordSession: vi.fn() }),
}));
vi.mock('../../context/QuestContext', () => ({ useQuest: () => ({ recordQuestEvent: vi.fn() }) }));
vi.mock('../../hooks/useSoundManager', () => ({
    useSoundManager: () => ({
        playFrenzy: vi.fn(), playStreak: vi.fn(), playLevelUp: vi.fn(),
        playMilestone: vi.fn(), playWrong: vi.fn(), vibrate: vi.fn(),
    }),
}));
vi.mock('../../hooks/useAnalytics', () => ({ useAnalytics: () => ({ logEvent: vi.fn() }) }));
vi.mock('../SettingsMenu', () => ({ SettingsMenu: () => null }));
vi.mock('../SessionProgressBar', () => ({ SessionProgressBar: () => null }));
vi.mock('../games/FrenzyOverlay', () => ({ FrenzyOverlay: () => null }));
vi.mock('../games/LevelUpBanner', () => ({ LevelUpBanner: () => null }));
vi.mock('../sensory/Explosion', () => ({ Explosion: () => null }));
vi.mock('../sensory/Bubble', () => ({
    Bubble: ({ speedMultiplier }: { speedMultiplier?: number }) => (
        <div data-testid="bubble-spy" data-speed={String(speedMultiplier)} />
    ),
}));

import { BubbleGameContainer } from '../games/BubbleGameContainer';

const makeConfig = (maxOnScreen: number, distractorRatio: number): GameConfig => ({
    modeName: 'test', spawnIntervalMs: 1000, maxOnScreen, distractorRatio, baseVelocity: 1,
    winCondition: { type: 'target_count', value: 10 }, failCondition: { type: 'timer_zero' },
    difficultyScale: 'linear', levelMultiplier: 1, theme: 'space', vfxEnabled: false,
});

const makeBehavior = (): IGameBehavior => ({
    generateNext: () => ({}),
    validate: () => true,
    initializeLevel: () => undefined,
    regenerateProblem: () => undefined,
    getInstructionKey: () => ({ key: 'bubble.popNumber', params: { number: 5 } }),
});

const makeEntity = (): BubbleEntity<number> => ({
    id: 'b1', x: 50, y: 0, content: 5, internalValue: 5, velocity: 1,
    variant: 'medium', isPopped: false, createdAt: 0,
});

const makeGameState = (): GameState => ({
    score: 0, combo: 0, strikes: 0, targetsPopped: 0, timeLeft: 45,
    isGameOver: false, isVictory: false, isFrenzy: false, powerUpState: null,
});

const lastConfig = (): GameConfig => {
    if (!holder.lastConfig) throw new Error('useGameEngine was not called');
    return holder.lastConfig;
};

describe('getYoungLearnerBubbleConfig (6 production configs)', () => {
    const cases: Array<[string, number, number]> = [
        ['sensory', 14, 2.0], ['zen', 8, 0.8], ['blitz', 10, 1.2],
        ['classic', 10, 1.5], ['survival', 10, 1.5], ['fusion', 10, 1.5],
    ];

    it.each(cases)('%s keeps cap, throughput and residency invariants', (_mode, maxOnScreen, ratio) => {
        const base = makeConfig(maxOnScreen, ratio);
        const scaled = getYoungLearnerBubbleConfig(base);
        expect(scaled.maxOnScreen).toBeLessThanOrEqual(YOUNG_LEARNER_MAX_ON_SCREEN_CAP);

        const scaledThroughput = (scaled.maxOnScreen * YOUNG_LEARNER_SPEED_FACTOR) / (1 + scaled.distractorRatio);
        expect(scaledThroughput).toBeGreaterThanOrEqual(base.maxOnScreen / (1 + base.distractorRatio) - 0.05);

        const worstCaseFallMs = ((13 / YOUNG_LEARNER_SPEED_FACTOR) + 4) * 1000;
        expect(scaled.targetLifespanMs).toBeGreaterThan(worstCaseFallMs);
        expect(scaled.distractorLifespanMs).toBeGreaterThan(BUBBLE_ENGINE_CONFIG.DISTRACTOR_LIFESPAN_MS);
    });
});

describe('BubbleGameContainer gentle bubbles by age', () => {
    const config = makeConfig(10, 1.5);
    const behavior = makeBehavior();
    const onComplete = vi.fn();
    // Factory: a fresh element each call so rerender() really re-renders (same props, same refs).
    const ui = () => <BubbleGameContainer config={config} behavior={behavior} onComplete={onComplete} />;

    beforeEach(() => {
        holder.lastConfig = null;
        holder.configs = [];
        holder.engine = {
            gameState: makeGameState(), entities: [makeEntity()],
            handlePop: vi.fn(), handleOffScreen: vi.fn(), getEffectiveSpeedMultiplier: () => 1,
            isDoublePointsActive: () => false, spawnBoss: vi.fn(), bossOnScreen: false,
            sessionLevelRefForBoss: { current: 1 }, updateBossTarget: vi.fn(),
            fusionState: null, mergeEvents: [],
        } as unknown as EngineReturn;
    });

    it.each([5, 6])('age %i gets slower, calmer bubbles', (age) => {
        holder.age = age;
        render(ui());
        expect(screen.getByTestId('bubble-spy').getAttribute('data-speed')).toBe('0.65');
        expect(lastConfig().maxOnScreen).toBeLessThanOrEqual(14);
        expect(lastConfig().targetLifespanMs).toBeGreaterThan(20000);
        expect(lastConfig().distractorRatio).toBeLessThan(config.distractorRatio);
    });

    it.each([7, 8])('age %i keeps the default config and speed', (age) => {
        holder.age = age;
        render(ui());
        expect(screen.getByTestId('bubble-spy').getAttribute('data-speed')).toBe('1');
        expect(lastConfig().targetLifespanMs).toBeUndefined();
        expect(lastConfig().maxOnScreen).toBe(config.maxOnScreen);
    });

    it('passes a referentially stable config to the engine across re-renders (age 5)', () => {
        holder.age = 5;
        const { rerender } = render(ui());
        const first = lastConfig();
        rerender(ui());
        expect(holder.configs.length).toBeGreaterThan(1);
        expect(holder.configs.every(c => c === first)).toBe(true);
    });
});

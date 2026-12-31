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
import { ARCADE_CONFIGS, BUBBLE_ENGINE_CONFIG } from '../../lib/worldConfig';
import { MathBehaviorStrategy } from '../../engines/bubble/strategies/MathStrategy';
import { SENSORY_DISTRACTOR_RATIO, SENSORY_MAX_ON_SCREEN_BY_VIEWPORT } from '../sensory/BubbleGame';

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

// Production tables: every arcade mode + every sensory viewport tier (no hand-copied numbers).
const arcadeCases = Object.entries(ARCADE_CONFIGS).map(
    ([mode, entry]): [string, number, number] => {
        if (entry.maxOnScreen === undefined) throw new Error(`ARCADE_CONFIGS.${mode} has no maxOnScreen`);
        return [mode, entry.maxOnScreen, entry.distractorRatio];
    }
);
const sensoryCases = SENSORY_MAX_ON_SCREEN_BY_VIEWPORT.map(
    (maxOnScreen): [string, number, number] => [`sensory@${maxOnScreen}`, maxOnScreen, SENSORY_DISTRACTOR_RATIO]
);

describe('getYoungLearnerBubbleConfig (production configs)', () => {
    const cases: Array<[string, number, number]> = [...sensoryCases, ...arcadeCases];

    it('covers all 3 sensory tiers (8, 10, 14) and every arcade mode', () => {
        expect([...SENSORY_MAX_ON_SCREEN_BY_VIEWPORT]).toEqual([8, 10, 14]);
        expect(arcadeCases.length).toBe(Object.keys(ARCADE_CONFIGS).length);
        expect(cases.length).toBe(3 + Object.keys(ARCADE_CONFIGS).length);
    });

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

describe('getYoungLearnerBubbleConfig guards', () => {
    const withPatch = (patch: Partial<GameConfig>): GameConfig => ({ ...makeConfig(10, 1.5), ...patch });

    it.each<[string, number | undefined]>([
        ['0', 0],
        ['NaN', Number.NaN],
        ['undefined', undefined],
    ])('returns the input unchanged when maxOnScreen is %s (no NaN)', (_label, maxOnScreen) => {
        const input = withPatch({ maxOnScreen });
        const out = getYoungLearnerBubbleConfig(input);
        expect(out).toBe(input);
        expect(out.distractorRatio).toBe(1.5);
        expect(Number.isNaN(out.distractorRatio)).toBe(false);
        expect(out.targetLifespanMs).toBeUndefined();
        expect(out.distractorLifespanMs).toBeUndefined();
    });

    it.each<[string, number | undefined]>([
        ['NaN', Number.NaN],
        ['negative', -2],
        ['undefined', undefined],
    ])('falls back to a finite ratio when distractorRatio is %s', (_label, distractorRatio) => {
        const out = getYoungLearnerBubbleConfig(withPatch({ distractorRatio }));
        expect(Number.isFinite(out.distractorRatio)).toBe(true);
        expect(out.distractorRatio).toBeGreaterThan(0);
        expect(Number.isFinite(out.maxOnScreen)).toBe(true);
    });
});

describe('MathBehaviorStrategy receives the calibrated sensory ratio', () => {
    it('spawns >= 42% targets over 60 draws (calibrated 0.95, not unscaled 2.0 ~33%)', () => {
        const calibrated = getYoungLearnerBubbleConfig(makeConfig(14, SENSORY_DISTRACTOR_RATIO));
        expect(calibrated.distractorRatio).toBe(0.95);

        const strategy = new MathBehaviorStrategy();
        strategy.initializeLevel(1, calibrated);
        strategy.regenerateProblem(1, calibrated, 0); // rotation hands the strategy the calibrated config
        const target = strategy.getTargetValue();

        let targets = 0;
        const draws = 60;
        for (let i = 0; i < draws; i++) {
            if (strategy.generateNext(calibrated).internalValue === target) targets++;
        }
        expect(targets / draws).toBeGreaterThanOrEqual(0.42);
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
            fusionState: {
                fusionStreak: 0, maxFusionStreak: 0, fusionBubblesSpawned: 0,
                totalMerges: 0, totalMergePoints: 0, fusionBubbleActive: false,
            },
            mergeEvents: [],
        } satisfies EngineReturn;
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

// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import i18n from '../../i18n';
import he from '../../i18n/locales/he.json';
import type { GameConfig, GameState, MergeEvent, FusionState, IGameBehavior } from '../../engines/bubble/types';
import type { useGameEngine } from '../../engines/bubble/useGameEngine';
import type { useProfile } from '../../context/ProfileContext';
import type { useQuest } from '../../context/QuestContext';
import type { useSoundManager } from '../../hooks/useSoundManager';
import type { useAnalytics } from '../../hooks/useAnalytics';

// W1.2a: Hebrew-clean HUD & Summary. Uses the REAL i18n singleton (he) — no react-i18next mock.
// Locale key parity is already covered by src/i18n/__tests__/locales-parity.test.ts.

type EngineReturn = ReturnType<typeof useGameEngine>;

const holder = vi.hoisted(() => ({ engine: null as EngineReturn | null }));

vi.mock('../../engines/bubble/useGameEngine', () => ({
    useGameEngine: () => holder.engine,
}));
vi.mock('../../context/ProfileContext', () => ({
    useProfile: (): ReturnType<typeof useProfile> =>
        ({ profile: null, updateProfile: vi.fn(), recordSession: vi.fn() }) as unknown as ReturnType<typeof useProfile>,
}));
vi.mock('../../context/QuestContext', () => ({
    useQuest: (): ReturnType<typeof useQuest> =>
        ({ recordQuestEvent: vi.fn() }) as unknown as ReturnType<typeof useQuest>,
}));
vi.mock('../../hooks/useSoundManager', () => ({
    useSoundManager: (): ReturnType<typeof useSoundManager> =>
        ({
            playFrenzy: vi.fn(), playStreak: vi.fn(), playLevelUp: vi.fn(),
            playMilestone: vi.fn(), playWrong: vi.fn(), vibrate: vi.fn(),
        }) as unknown as ReturnType<typeof useSoundManager>,
}));
vi.mock('../../hooks/useAnalytics', () => ({
    useAnalytics: (): ReturnType<typeof useAnalytics> =>
        ({ logEvent: vi.fn() }) as unknown as ReturnType<typeof useAnalytics>,
}));
// Presentational children that are irrelevant to these assertions.
vi.mock('../SettingsMenu', () => ({ SettingsMenu: () => null }));
vi.mock('../SessionProgressBar', () => ({ SessionProgressBar: () => null }));
vi.mock('../games/FrenzyOverlay', () => ({ FrenzyOverlay: () => null }));
vi.mock('../games/LevelUpBanner', () => ({ LevelUpBanner: () => null }));
vi.mock('../sensory/Bubble', () => ({ Bubble: () => null }));
vi.mock('../sensory/Explosion', () => ({ Explosion: () => null }));

import { SessionSummary } from '../SessionSummary';
import { BubbleGameContainer } from '../games/BubbleGameContainer';

const makeConfig = (type: GameConfig['winCondition']['type'], value: number): GameConfig => ({
    modeName: 'test',
    spawnIntervalMs: 1000,
    maxOnScreen: 5,
    distractorRatio: 1,
    baseVelocity: 1,
    winCondition: { type, value },
    failCondition: { type: 'timer_zero' },
    difficultyScale: 'linear',
    levelMultiplier: 1,
    theme: 'space',
    vfxEnabled: false,
});

const makeBehavior = (): IGameBehavior => ({
    generateNext: () => ({}),
    validate: () => true,
    initializeLevel: () => undefined,
    regenerateProblem: () => undefined,
    getInstructionKey: () => ({ key: 'bubble.popNumber', params: { number: 5 } }),
});

const makeGameState = (): GameState => ({
    score: 0, combo: 0, strikes: 0, targetsPopped: 0, timeLeft: 45,
    isGameOver: false, isVictory: false, isFrenzy: false, powerUpState: null,
});

const makeFusionState = (): FusionState => ({
    fusionStreak: 0, maxFusionStreak: 0, fusionBubblesSpawned: 0,
    totalMerges: 0, totalMergePoints: 0, fusionBubbleActive: false,
});

const setEngine = (mergeEvents: MergeEvent[] = []): void => {
    holder.engine = {
        gameState: makeGameState(),
        entities: [],
        handlePop: vi.fn(),
        handleOffScreen: vi.fn(),
        getEffectiveSpeedMultiplier: () => 1,
        isDoublePointsActive: () => false,
        spawnBoss: vi.fn(),
        bossOnScreen: false,
        sessionLevelRefForBoss: { current: 1 },
        updateBossTarget: vi.fn(),
        fusionState: makeFusionState(),
        mergeEvents,
    };
};

const renderContainer = (config: GameConfig, arcadeMode?: string): void => {
    render(<BubbleGameContainer config={config} behavior={makeBehavior()} onComplete={vi.fn()} arcadeMode={arcadeMode} />);
};

const forbiddenChipClasses = ['text-[9px]', 'text-[10px]', 'uppercase', 'tracking-widest'];

describe('W1.2a Hebrew-clean HUD & Summary', () => {
    const previousLanguage = i18n.language;

    beforeAll(async () => { await i18n.changeLanguage('he'); });
    afterAll(async () => { await i18n.changeLanguage(previousLanguage); });
    beforeEach(() => { setEngine(); });

    it('SessionSummary renders the Hebrew stars label, not "Stars"', () => {
        render(
            <SessionSummary isOpen starsGained={2} correctCount={3} totalCount={4} totalScore={50} onPlayAgain={vi.fn()} onExit={vi.fn()} />
        );
        expect(he.summary.stars).toBe('כוכבים');
        expect(screen.getByText('כוכבים')).toBeInTheDocument();
        expect(screen.queryByText('Stars')).not.toBeInTheDocument();
    });

    it('non-Blitz time_limit timer renders "45 שנ׳", not "45s"', () => {
        renderContainer(makeConfig('time_limit', 45));
        expect(screen.getByText('45 שנ׳')).toBeInTheDocument();
        expect(screen.queryByText('45s')).not.toBeInTheDocument();
    });

    it('Blitz timer is Hebrew and the title chip / instruction use text-xs without uppercase tracking', () => {
        renderContainer(makeConfig('time_limit', 45), 'blitz');
        expect(screen.getByText('45 שנ׳')).toBeInTheDocument();
        expect(screen.queryByText('45s')).not.toBeInTheDocument();

        const chip = screen.getByText(he.blitz.titleChip);
        const instruction = screen.getByText(he.blitz.instruction);
        for (const el of [chip, instruction]) {
            expect(el.className).toContain('text-xs');
            for (const cls of forbiddenChipClasses) {
                expect(el.className).not.toContain(cls);
            }
        }
    });

    it('fusion merge toast is localized, isolated and RTL', () => {
        setEngine([{
            id: 'm1', centerId: 'c1', consumedIds: ['a', 'b'], centerX: 50, centerY: 100,
            points: 30, multiplier: 3, tier: 1, timestamp: 0,
        }]);
        renderContainer(makeConfig('endless', 0), 'fusion');
        const toast = screen.getByTestId('fusion-merged');
        expect(toast).toHaveTextContent('×3 · 2 ממוזגות');
        expect(toast).not.toHaveTextContent('merged');
        expect(toast).toHaveAttribute('dir', 'rtl');
        expect(toast.style.unicodeBidi).toBe('isolate');
        expect(toast.className).toContain('text-xs');
    });
});

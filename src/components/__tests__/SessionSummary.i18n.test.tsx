// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { SessionSummary } from '../SessionSummary';
import { BubbleGameContainer } from '../games/BubbleGameContainer';
import i18n from '../../i18n';
import he from '../../i18n/locales/he.json';
import type { GameConfig, GameState, IGameBehavior, MergeEvent } from '../../engines/bubble/types';
import type { useGameEngine } from '../../engines/bubble/useGameEngine';
import type { useProfile } from '../../context/ProfileContext';
import type { useQuest } from '../../context/QuestContext';
import type { useSoundManager } from '../../hooks/useSoundManager';
import type { useAnalytics } from '../../hooks/useAnalytics';

const hoisted = vi.hoisted(() => ({
    useGameEngine: vi.fn(),
    useProfile: vi.fn(),
    useQuest: vi.fn(),
    useSoundManager: vi.fn(),
    useAnalytics: vi.fn(),
}));

vi.mock('../../engines/bubble/useGameEngine', () => ({ useGameEngine: hoisted.useGameEngine }));
vi.mock('../../context/ProfileContext', () => ({ useProfile: hoisted.useProfile }));
vi.mock('../../context/QuestContext', () => ({ useQuest: hoisted.useQuest }));
vi.mock('../../hooks/useSoundManager', () => ({ useSoundManager: hoisted.useSoundManager }));
vi.mock('../../hooks/useAnalytics', () => ({ useAnalytics: hoisted.useAnalytics }));

const renderSummary = (coinsEarned?: number) =>
    render(
        <I18nextProvider i18n={i18n}>
            <SessionSummary
                isOpen={true}
                starsGained={2}
                correctCount={5}
                totalCount={6}
                totalScore={120}
                coinsEarned={coinsEarned}
                onPlayAgain={vi.fn()}
                onExit={vi.fn()}
            />
        </I18nextProvider>
    );

const timeLimitConfig: GameConfig = {
    modeName: 'Blitz',
    spawnIntervalMs: 1000,
    maxOnScreen: 6,
    distractorRatio: 2,
    baseVelocity: 1,
    winCondition: { type: 'time_limit', value: 60 },
    failCondition: { type: 'timer_zero' },
    difficultyScale: 'static',
    levelMultiplier: 1,
    theme: 'space',
    vfxEnabled: false,
};

const behavior: IGameBehavior = {
    generateNext: vi.fn(() => ({})),
    validate: vi.fn(() => true),
    initializeLevel: vi.fn(),
    regenerateProblem: vi.fn(),
};

const mergeEvent: MergeEvent = {
    id: 'f1',
    centerId: 'c1',
    consumedIds: ['a', 'b'],
    centerX: 50,
    centerY: 200,
    points: 30,
    multiplier: 3,
    tier: 3,
    timestamp: 0,
};

const gameState: GameState = {
    score: 0,
    combo: 0,
    strikes: 0,
    targetsPopped: 0,
    timeLeft: 45,
    isGameOver: false,
    isVictory: false,
    isFrenzy: false,
    powerUpState: null,
};

const mockHooks = () => {
    hoisted.useGameEngine.mockReturnValue({
        entities: [],
        gameState,
        handlePop: vi.fn(),
        handleOffScreen: vi.fn(),
        getEffectiveSpeedMultiplier: () => 1,
        isDoublePointsActive: false,
        spawnBoss: vi.fn(),
        bossOnScreen: false,
        sessionLevelRefForBoss: { current: 1 },
        updateBossTarget: vi.fn(),
        fusionState: null,
        mergeEvents: [mergeEvent],
    } as unknown as ReturnType<typeof useGameEngine>);
    hoisted.useProfile.mockReturnValue({
        profile: null,
        updateProfile: vi.fn(),
        recordSession: vi.fn(),
    } as unknown as ReturnType<typeof useProfile>);
    hoisted.useQuest.mockReturnValue({
        recordQuestEvent: vi.fn(),
    } as unknown as ReturnType<typeof useQuest>);
    hoisted.useSoundManager.mockReturnValue({
        playFrenzy: vi.fn(),
        playStreak: vi.fn(),
        playLevelUp: vi.fn(),
        playMilestone: vi.fn(),
        playWrong: vi.fn(),
        playCorrect: vi.fn(),
        vibrate: vi.fn(),
    } as unknown as ReturnType<typeof useSoundManager>);
    hoisted.useAnalytics.mockReturnValue({
        logEvent: vi.fn(),
    } as unknown as ReturnType<typeof useAnalytics>);
};

const renderGame = (arcadeMode?: string) =>
    render(
        <I18nextProvider i18n={i18n}>
            <BubbleGameContainer
                config={timeLimitConfig}
                behavior={behavior}
                onComplete={vi.fn()}
                arcadeMode={arcadeMode}
            />
        </I18nextProvider>
    );

describe('SessionSummary i18n (W1.2)', () => {
    const previousLanguage = i18n.language;

    beforeAll(async () => {
        await i18n.changeLanguage('he');
    });

    afterAll(async () => {
        cleanup();
        await i18n.changeLanguage(previousLanguage);
    });

    it('renders the localized stars label and hides coins when coinsEarned is omitted', () => {
        renderSummary();
        const stars = screen.getByTestId('summary-stars');
        expect(stars.textContent).toContain('כוכבים');
        expect(stars.textContent).not.toContain('Stars');
        expect(screen.queryByTestId('summary-coins')).toBeNull();
        cleanup();
    });

    it('renders the coins card only when coinsEarned > 0', () => {
        renderSummary(7);
        const coins = screen.getByTestId('summary-coins');
        expect(coins.textContent).toContain('+7');
        expect(coins.textContent).toContain(he.shop.coins);
        cleanup();

        renderSummary(0);
        expect(screen.queryByTestId('summary-coins')).toBeNull();
        cleanup();
    });

    it('renders the Hebrew HUD timer chip in BubbleGameContainer at text-xs with no uppercase/tiny styling', () => {
        mockHooks();
        const { container } = renderGame();

        const timer = screen.getByText('45 שנ׳');
        expect(container.textContent).not.toContain('45s');

        const chip = timer.className;
        expect(chip).toContain('text-xs');
        expect(chip).not.toContain('uppercase');
        expect(chip).not.toContain('tracking-widest');
        expect(chip).not.toContain('text-[9px]');
        cleanup();
    });

    it('renders the Blitz HUD timer in Hebrew seconds, not "45s"', () => {
        mockHooks();
        const { container } = renderGame('blitz');

        expect(screen.getByText('45 שנ׳')).toBeTruthy();
        expect(container.textContent).not.toContain('45s');
        cleanup();
    });

    it('renders the fusion merge toast in Hebrew with a bidi-isolated RTL span', () => {
        mockHooks();
        renderGame();

        const toast = screen.getByTestId('fusion-merged');
        expect(toast.textContent).toBe('×3 · 2 ממוזגות');
        expect(toast.textContent).not.toContain('merged');
        expect(toast.getAttribute('dir')).toBe('rtl');
        expect(toast.style.unicodeBidi).toBe('isolate');
        expect(toast.className).toContain('text-xs');
        cleanup();
    });
});

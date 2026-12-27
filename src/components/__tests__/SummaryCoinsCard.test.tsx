// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import i18n from '../../i18n';
import he from '../../i18n/locales/he.json';
import { SessionSummary } from '../SessionSummary';
import { PracticeMode } from '../PracticeMode';

// W1.2c: SessionSummary shows a "+N 🪙" card. REAL i18n singleton (he), no react-i18next mock.
// PracticeMode tests drive the real Game Over effect -> real SessionSummary.

const m = vi.hoisted(() => {
    const noop = () => undefined;
    return {
        addCoins: vi.fn<(amount: number) => void>(),
        completeDailyChallenge: vi.fn<() => { total: number; newStreak: number } | null>(),
        addDailyChallengeCorrect: vi.fn<(n: number) => void>(),
        updateArcadeBestScore: vi.fn(),
        recordSession: vi.fn(),
        incrementStreak: vi.fn(),
        resetStreak: vi.fn(),
        session: {
            isGameOver: true, mode: 'SURVIVAL', correct: 4, attempts: 5, score: 40,
            lives: 0, timeLeft: 0, combo: 0, count: 5,
        },
        profile: { settings: { soundGarden: false }, arcadeStats: {} },
        sound: {
            playLevelUp: noop, playCorrect: noop, playWrong: noop, vibrate: noop,
        },
        feedback: {
            mascotEmotion: 'happy', mascotMessage: '', showBubble: false, showStars: false,
            showConfetti: false, burstId: 0, celebrate: noop, encourage: noop,
            clearStars: noop, clearAll: noop,
        },
        practice: {
            problem: null, initSession: noop, nextProblem: noop, restartSession: noop,
            submitResult: noop, evaluateAnswer: noop,
        },
        analytics: { logEvent: noop },
        answerFlow: { isProcessing: false, submitAnswer: noop },
        todayChallenge: { mode: 'survival', target: 3 },
    };
});

vi.mock('../../hooks/usePracticeSession', () => ({
    usePracticeSession: () => ({ ...m.practice, session: m.session }),
}));
vi.mock('../../context/ProfileContext', () => ({
    useProfile: () => ({
        profile: m.profile,
        addCoins: m.addCoins,
        incrementStreak: m.incrementStreak,
        resetStreak: m.resetStreak,
        updateArcadeBestScore: m.updateArcadeBestScore,
        recordSession: m.recordSession,
    }),
}));
vi.mock('../../context/QuestContext', () => ({
    useQuest: () => ({
        completeDailyChallenge: m.completeDailyChallenge,
        todayChallenge: m.todayChallenge,
        addDailyChallengeCorrect: m.addDailyChallengeCorrect,
        dailyChallengeCorrect: 0,
    }),
}));
vi.mock('../../hooks/useSoundManager', () => ({ useSoundManager: () => m.sound }));
vi.mock('../../hooks/useAnalytics', () => ({ useAnalytics: () => m.analytics }));
vi.mock('../../hooks/useAnswerFlow', () => ({ useAnswerFlow: () => m.answerFlow }));
vi.mock('../../hooks/useFeedbackEffects', () => ({ useFeedbackEffects: () => m.feedback }));
// Stub only unrelated overlays; SessionSummary stays REAL.
vi.mock('../games/ModeSelectorOverlay', () => ({ ModeSelectorOverlay: () => null }));
vi.mock('../practice/CheckpointBanner', () => ({ CheckpointBanner: () => null }));
vi.mock('../GameMenuModal', () => ({ GameMenuModal: () => null }));
vi.mock('../SettingsModal', () => ({ SettingsModal: () => null }));

type SummaryOverrides = Partial<React.ComponentProps<typeof SessionSummary>>;

function renderSummary(overrides: SummaryOverrides = {}) {
    return render(
        <SessionSummary
            isOpen
            starsGained={2}
            correctCount={6}
            totalCount={10}
            totalScore={60}
            onPlayAgain={vi.fn()}
            onExit={vi.fn()}
            {...overrides}
        />
    );
}

describe('SessionSummary coins card (W1.2c)', () => {
    const previousLanguage = i18n.language;

    beforeAll(async () => { await i18n.changeLanguage('he'); });
    afterAll(async () => { await i18n.changeLanguage(previousLanguage); });
    beforeEach(() => { vi.clearAllMocks(); });

    it('hides the coins card when coinsEarned is omitted', () => {
        renderSummary();
        expect(screen.queryByTestId('summary-coins')).toBeNull();
    });

    it('hides the coins card when coinsEarned is 0', () => {
        renderSummary({ coinsEarned: 0 });
        expect(screen.queryByTestId('summary-coins')).toBeNull();
    });

    it('shows +7 🪙 with the Hebrew coins label when coinsEarned is 7', () => {
        renderSummary({ coinsEarned: 7 });
        const card = screen.getByTestId('summary-coins');
        expect(card.textContent).toContain('🪙');
        expect(card.textContent).toContain(he.shop.coins);
        expect(he.shop.coins).toBe('מטבעות');
        const amount = card.querySelector('span[dir="ltr"]');
        expect(amount?.textContent).toBe('+7');
    });

    it('PracticeMode Game Over: practice coins + completed daily bonus render as +19', () => {
        m.completeDailyChallenge.mockReturnValue({ total: 15, newStreak: 1 });
        render(<PracticeMode targetLevel={1} onExit={vi.fn()} dailyChallengeMode="survival" dailyChallengeTarget={3} />);
        expect(m.addCoins).toHaveBeenCalledWith(4);
        expect(m.completeDailyChallenge).toHaveBeenCalledTimes(1);
        const card = screen.getByTestId('summary-coins');
        expect(card.querySelector('span[dir="ltr"]')?.textContent).toBe('+19');
        expect(card.textContent).toContain('מטבעות');
    });

    it('PracticeMode Game Over: incomplete daily challenge shows practice coins only (+4)', () => {
        m.completeDailyChallenge.mockReturnValue(null);
        render(<PracticeMode targetLevel={1} onExit={vi.fn()} dailyChallengeMode="survival" dailyChallengeTarget={10} />);
        expect(m.addCoins).toHaveBeenCalledWith(4);
        expect(m.completeDailyChallenge).not.toHaveBeenCalled();
        const card = screen.getByTestId('summary-coins');
        expect(card.querySelector('span[dir="ltr"]')?.textContent).toBe('+4');
        expect(card.textContent).toContain('מטבעות');
    });
});

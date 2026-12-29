// @vitest-environment jsdom
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import i18n from '../../i18n';
import { SessionSummary } from '../SessionSummary';
import { GameOrchestrator } from '../GameOrchestrator';
import { CURRICULUM } from '../../data/learningPath';
import type { MascotCharacter } from '../mascot/Mascot';

// Minimal stubs: only PracticeMode exposes what W2.1b needs; GameOrchestrator stays REAL.
vi.mock('../PracticeMode', () => ({
    PracticeMode: (p: { targetLevel: number; problemConfig?: unknown; onNextNode?: () => void }) => (
        <div data-testid="pm" data-level={p.targetLevel} data-config={JSON.stringify(p.problemConfig ?? null)} data-has-next={String(!!p.onNextNode)}>
            <button data-testid="pm-next" onClick={() => p.onNextNode?.()} />
        </div>
    ),
}));
vi.mock('../../context/ProgressContext', () => ({ useProgress: () => ({ completeNode: () => undefined }) }));
vi.mock('../../context/ProfileContext', () => ({ useProfile: () => ({ profile: null }) }));
vi.mock('../../context/QuestContext', () => ({
    useQuest: () => ({ todayChallenge: { mode: 'zen', target: 1 }, addDailyChallengeCorrect: () => undefined, completeDailyChallenge: () => null, dailyChallengeCorrect: 0 }),
}));
vi.mock('../../hooks/useAnalytics', () => {
    const logEvent = () => undefined; // stable identity (effect dep)
    return { useAnalytics: () => ({ logEvent }) };
});
vi.mock('../sensory/BubbleGame', () => ({ BubbleGame: () => null }));
vi.mock('../lessons/LessonModal', () => ({ LessonModal: () => <div data-testid="lesson-stub" /> }));
vi.mock('../games/MemoryDuelGame', () => ({ MemoryDuelGame: () => null }));
vi.mock('../games/MathInvadersGame', () => ({ MathInvadersGame: () => null }));

// W2.1a: calm session-end celebration. REAL i18n singleton (he), no react-i18next mock.

interface Opts {
    stars?: number;
    correct?: number;
    total?: number;
    mascot?: MascotCharacter;
    onNextNode?: () => void;
}

const renderSummary = ({ stars = 0, correct = 5, total = 10, mascot, onNextNode }: Opts = {}) =>
    render(
        <SessionSummary
            isOpen
            starsGained={stars}
            correctCount={correct}
            totalCount={total}
            totalScore={100}
            mascotCharacter={mascot}
            onPlayAgain={() => undefined}
            onNextNode={onNextNode}
            onExit={() => undefined}
        />,
    );

const earnedCount = () =>
    screen.getAllByTestId('summary-reveal-star').filter((el) => el.getAttribute('data-earned') === 'true').length;

describe('SessionSummary celebration (W2.1a)', () => {
    let prevLang: string;
    beforeAll(async () => {
        prevLang = i18n.language;
        await i18n.changeLanguage('he');
    });
    afterAll(async () => {
        await i18n.changeLanguage(prevLang);
    });

    it.each([[0, 0], [1, 1], [2, 2], [3, 3], [5, 3], [-1, 0]])(
        'starsGained=%i reveals %i earned stars (of 3)',
        (stars, earned) => {
            renderSummary({ stars });
            expect(screen.getAllByTestId('summary-reveal-star')).toHaveLength(3);
            expect(earnedCount()).toBe(earned);
            cleanup();
        },
    );

    it.each([
        [8, 10, 'excited'],
        [6, 10, 'happy'],
        [2, 10, 'encourage'],
    ])('%i/%i correct -> mascot emotion %s (never sad)', (correct, total, emotion) => {
        renderSummary({ correct, total });
        const mascot = screen.getByTestId('mascot-container');
        expect(mascot.getAttribute('data-emotion')).toBe(emotion);
        expect(mascot.getAttribute('data-emotion')).not.toBe('sad');
        cleanup();
    });

    it('passes a custom mascot character through, defaulting to owl', () => {
        renderSummary({ mascot: 'lion' });
        expect(screen.getByTestId('mascot-container').getAttribute('data-character')).toBe('lion');
        cleanup();
        renderSummary();
        expect(screen.getByTestId('mascot-container').getAttribute('data-character')).toBe('owl');
    });

    it('shows confetti at 80% and not at 79%', () => {
        renderSummary({ correct: 8, total: 10 });
        expect(screen.getByTestId('summary-confetti')).toBeTruthy();
        cleanup();
        renderSummary({ correct: 79, total: 100 });
        expect(screen.queryByTestId('summary-confetti')).toBeNull();
    });

    it('keeps 44px touch targets on both action buttons', () => {
        renderSummary();
        expect(screen.getByTestId('summary-play-again').className).toContain('min-h-[44px]');
        expect(screen.getByTestId('summary-home').className).toContain('min-h-[44px]');
    });

    it('wraps +stars and accuracy% in <bdi dir="ltr">', () => {
        renderSummary({ stars: 2, correct: 8, total: 10 });
        const stars = screen.getByTestId('summary-stars').querySelector('bdi[dir="ltr"]');
        const accuracy = screen.getByTestId('summary-accuracy').querySelector('bdi[dir="ltr"]');
        expect(stars?.textContent).toBe('+2');
        expect(accuracy?.textContent).toBe('80%');
    });

    it('hides next-node without onNextNode, even with stars', () => {
        renderSummary({ stars: 3 });
        expect(screen.queryByTestId('summary-next-node')).toBeNull();
    });

    it('hides next-node when starsGained is 0, even with onNextNode', () => {
        renderSummary({ stars: 0, onNextNode: () => undefined });
        expect(screen.queryByTestId('summary-next-node')).toBeNull();
    });

    it('renders a 44px Hebrew next-node button that fires onNextNode once', () => {
        const onNextNode = vi.fn();
        renderSummary({ stars: 1, onNextNode });
        const btn = screen.getByTestId('summary-next-node');
        expect(btn.className).toContain('min-h-[44px]');
        expect(btn.textContent).toBe('לשלב הבא');
        fireEvent.click(btn);
        expect(onNextNode).toHaveBeenCalledTimes(1);
    });
});

// W2.1b: GameOrchestrator wiring. NOTE: nodes[0] is SENSORY and nodes[1] a LESSON (neither renders
// PracticeMode), so we start at the first adjacent PRACTICE/CHALLENGE pair with differing level/config.
describe('GameOrchestrator next-node wiring (W2.1b)', () => {
    const allNodes = CURRICULUM.flatMap((u) => u.nodes);
    const isPractice = (t: string) => t === 'PRACTICE' || t === 'CHALLENGE';
    const idx = allNodes.findIndex((n, i) => {
        const nx = allNodes[i + 1];
        return !!nx && isPractice(n.type) && isPractice(nx.type) &&
            (n.targetLevel !== nx.targetLevel || JSON.stringify(n.config) !== JSON.stringify(nx.config));
    });
    const pmLevel = () => screen.getByTestId('pm').getAttribute('data-level');
    const pmConfig = () => screen.getByTestId('pm').getAttribute('data-config');

    it('advances to the next curriculum node (level + config) on onNextNode', () => {
        expect(idx).toBeGreaterThanOrEqual(0);
        const [from, to] = [allNodes[idx], allNodes[idx + 1]];
        render(<GameOrchestrator targetLevel={99} node={from} onExit={() => undefined} />);
        expect(pmLevel()).toBe(String(from.targetLevel ?? 99));
        expect(pmConfig()).toBe(JSON.stringify(from.config ?? null));
        fireEvent.click(screen.getByTestId('pm-next'));
        expect(pmLevel()).toBe(String(to.targetLevel ?? 99));
        expect(pmConfig()).toBe(JSON.stringify(to.config ?? null));
    });

    it('passes undefined onNextNode on the final curriculum node', () => {
        render(<GameOrchestrator targetLevel={1} node={allNodes[allNodes.length - 1]} onExit={() => undefined} />);
        expect(screen.getByTestId('pm').getAttribute('data-has-next')).toBe('false');
    });
});

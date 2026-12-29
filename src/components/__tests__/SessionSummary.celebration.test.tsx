// @vitest-environment jsdom
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import i18n from '../../i18n';
import { SessionSummary } from '../SessionSummary';
import type { MascotCharacter } from '../mascot/Mascot';

// W2.1a: calm session-end celebration. REAL i18n singleton (he), no react-i18next mock.

interface Opts {
    stars?: number;
    correct?: number;
    total?: number;
    mascot?: MascotCharacter;
}

const renderSummary = ({ stars = 0, correct = 5, total = 10, mascot }: Opts = {}) =>
    render(
        <SessionSummary
            isOpen
            starsGained={stars}
            correctCount={correct}
            totalCount={total}
            totalScore={100}
            mascotCharacter={mascot}
            onPlayAgain={() => undefined}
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
});

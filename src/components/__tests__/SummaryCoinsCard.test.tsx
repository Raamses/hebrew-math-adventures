// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import i18n from '../../i18n';
import he from '../../i18n/locales/he.json';
import { SessionSummary } from '../SessionSummary';
import { awardSessionCoins } from '../PracticeMode';

// W1.2c: SessionSummary shows a "+N 🪙" card. REAL i18n singleton (he), no react-i18next mock.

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

    it('producer -> view: practice coins + daily bonus render as +16', () => {
        const addCoinsSpy = vi.fn<(amount: number) => void>();
        const practiceCoins = awardSessionCoins(6, addCoinsSpy);
        expect(addCoinsSpy).toHaveBeenCalledWith(6);
        expect(practiceCoins).toBe(6);

        const dailyBonus = 10;
        renderSummary({ coinsEarned: practiceCoins + dailyBonus });
        const card = screen.getByTestId('summary-coins');
        expect(card.querySelector('span[dir="ltr"]')?.textContent).toBe('+16');
        expect(card.textContent).toContain('מטבעות');
    });
});

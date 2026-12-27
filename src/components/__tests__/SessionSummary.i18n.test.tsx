// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { SessionSummary } from '../SessionSummary';
import i18n from '../../i18n';
import he from '../../i18n/locales/he.json';
import en from '../../i18n/locales/en.json';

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

    it('defines the W1.2 keys as non-empty strings in both locales', () => {
        for (const locale of [he, en]) {
            expect(locale.summary.stars).toEqual(expect.any(String));
            expect(locale.summary.stars.length).toBeGreaterThan(0);
            expect(locale.game.secondsShort).toEqual(expect.any(String));
            expect(locale.game.secondsShort.length).toBeGreaterThan(0);
            expect(locale.game.fusionMerged).toEqual(expect.any(String));
            expect(locale.game.fusionMerged.length).toBeGreaterThan(0);
        }
    });

    it('interpolates Hebrew HUD strings without English words', () => {
        const seconds = i18n.t('game.secondsShort', { lng: 'he', count: 45 });
        const merged = i18n.t('game.fusionMerged', { lng: 'he', multiplier: 3, count: 2 });

        expect(seconds).toMatch(/[֐-׿]/);
        expect(seconds).toContain('45');
        expect(seconds).not.toContain('45s');

        expect(merged).toMatch(/[֐-׿]/);
        expect(merged).toContain('×3');
        expect(merged).not.toContain('merged');
    });
});

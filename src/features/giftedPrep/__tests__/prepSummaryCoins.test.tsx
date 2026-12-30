// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import i18n from '../../../i18n';
import he from '@/i18n/locales/he.json';
import en from '@/i18n/locales/en.json';
import type { useProfile } from '@/context/ProfileContext';
import { PrepSummary } from '../components/PrepSummary';

type ProfileValue = ReturnType<typeof useProfile>;

const { holder } = vi.hoisted(() => ({
    holder: { throws: false, addCoins: vi.fn<(amount: number) => void>() },
}));
vi.mock('@/context/ProfileContext', () => ({
    useProfile: (): ProfileValue => {
        if (holder.throws) throw new Error('useProfile must be used within ProfileProvider');
        return { addCoins: holder.addCoins } as unknown as ProfileValue;
    },
}));

let previousLanguage = 'he';
beforeAll(async () => {
    previousLanguage = i18n.language;
    await i18n.changeLanguage('he');
});
afterAll(async () => {
    await i18n.changeLanguage(previousLanguage);
});
beforeEach(() => {
    holder.throws = false;
    holder.addCoins.mockClear();
});
afterEach(cleanup);

const summary = (correct: number, total: number) => (
    <PrepSummary correct={correct} total={total} onAgain={vi.fn()} onHome={vi.fn()} />
);

describe('PrepSummary shared coins', () => {
    it('awards `correct` coins once across re-renders and shows the card', () => {
        const { rerender } = render(summary(4, 5));
        rerender(summary(4, 5));
        rerender(summary(4, 5));
        expect(holder.addCoins).toHaveBeenCalledTimes(1);
        expect(holder.addCoins).toHaveBeenCalledWith(4);
        expect(screen.getByTestId('prep-summary-coins').textContent).toContain('+4');
    });

    it('awards nothing and hides the card when correct is 0', () => {
        render(summary(0, 5));
        expect(holder.addCoins).not.toHaveBeenCalled();
        expect(screen.queryByTestId('prep-summary-coins')).toBeNull();
    });

    it('renders safely without a ProfileProvider (card shown, nothing awarded)', () => {
        holder.throws = true;
        render(summary(3, 5));
        expect(screen.getByTestId('prep-summary')).toBeTruthy();
        expect(screen.getByTestId('prep-summary-coins').textContent).toContain('+3');
        expect(holder.addCoins).not.toHaveBeenCalled();
    });
});

const stringsOf = (value: unknown): string[] => {
    if (typeof value === 'string') return [value];
    if (value && typeof value === 'object') return Object.values(value).flatMap(stringsOf);
    return [];
};

describe('prep.hub copy stays calm', () => {
    const BANNED = ['מבחן', 'exam', 'מחוננ', 'gifted'];
    it.each([['he', he.prep.hub], ['en', en.prep.hub]])('%s has no exam / gifted wording', (_lang, hub) => {
        const strings = stringsOf(hub);
        expect(strings.length).toBeGreaterThan(0);
        for (const s of strings) {
            for (const word of BANNED) expect(s.toLowerCase()).not.toContain(word);
        }
    });
});

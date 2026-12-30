// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import i18n from '../../../i18n';
import he from '@/i18n/locales/he.json';
import en from '@/i18n/locales/en.json';
import type { useProfile } from '@/context/ProfileContext';
import { PrepSummary } from '../components/PrepSummary';
import { MockResultsB, type PartResultB } from '../components/MockResultsB';

type ProfileCtx = ReturnType<typeof useProfile>;
type MockCtx = { profile: { age: number } | null } & Pick<ProfileCtx, 'addCoins'>;

const { holder } = vi.hoisted(() => ({
    holder: {
        throws: false,
        profile: { age: 8 } as { age: number } | null,
        addCoins: vi.fn<(amount: number) => void>(),
    },
}));
vi.mock('@/context/ProfileContext', () => ({
    useProfile: (): ProfileCtx => {
        if (holder.throws) throw new Error('useProfile must be used within ProfileProvider');
        const value = { profile: holder.profile, addCoins: holder.addCoins } satisfies MockCtx;
        return value as unknown as ProfileCtx; // the only cast: the other context members are unused here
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
    holder.profile = { age: 8 };
    holder.addCoins.mockClear();
});
afterEach(cleanup);

const summary = (correct: number, total: number) => (
    <PrepSummary correct={correct} total={total} onAgain={vi.fn()} onHome={vi.fn()} />
);

describe('PrepSummary shared coins', () => {
    it('awards `correct` coins once across re-renders and shows the labelled card', () => {
        const { rerender } = render(summary(4, 5));
        rerender(summary(4, 5));
        rerender(summary(4, 5));
        expect(holder.addCoins).toHaveBeenCalledTimes(1);
        expect(holder.addCoins).toHaveBeenCalledWith(4);
        const card = screen.getByTestId('prep-summary-coins').textContent ?? '';
        expect(card).toContain('+4');
        expect(card).toContain('מטבעות');
    });

    it('awards nothing and hides the card when correct is 0', () => {
        render(summary(0, 5));
        expect(holder.addCoins).not.toHaveBeenCalled();
        expect(screen.queryByTestId('prep-summary-coins')).toBeNull();
    });

    it('does not burn the guard without an active profile, then awards once when one appears', () => {
        holder.profile = null;
        const { rerender } = render(summary(3, 5));
        expect(holder.addCoins).not.toHaveBeenCalled();
        holder.profile = { age: 8 };
        rerender(summary(3, 5));
        rerender(summary(3, 5));
        expect(holder.addCoins).toHaveBeenCalledTimes(1);
        expect(holder.addCoins).toHaveBeenCalledWith(3);
    });

    it('renders safely without a ProfileProvider (card shown, nothing awarded)', () => {
        holder.throws = true;
        expect(() => render(summary(3, 5))).not.toThrow();
        expect(screen.getByTestId('prep-summary')).toBeTruthy();
        expect(screen.getByTestId('prep-summary-coins').textContent).toContain('+3');
        expect(holder.addCoins).not.toHaveBeenCalled();
    });
});

describe('MockResultsB shared coins', () => {
    const part = (section: PartResultB['section'], correct: number): PartResultB =>
        ({ section, answered: 5, correct, total: 5, usedSeconds: 60 });

    it('sums correct across parts, awards once, and shows the labelled card', () => {
        const results = [part('verbal', 2), part('quant', 1), part('figural', 3)];
        const { rerender } = render(<MockResultsB results={results} onAgain={vi.fn()} onHome={vi.fn()} />);
        rerender(<MockResultsB results={results} onAgain={vi.fn()} onHome={vi.fn()} />);
        expect(holder.addCoins).toHaveBeenCalledTimes(1);
        expect(holder.addCoins).toHaveBeenCalledWith(6);
        const card = screen.getByTestId('prep-summary-coins').textContent ?? '';
        expect(card).toContain('+6');
        expect(card).toContain('מטבעות');
    });
});

const stringsOf = (value: unknown): string[] => {
    if (typeof value === 'string') return [value];
    if (value && typeof value === 'object') return Object.values(value).flatMap(stringsOf);
    return [];
};

describe('kid-facing prep copy stays calm', () => {
    const SUBTREES = ['tile', 'hub', 'sections', 'readAloud', 'player', 'summary', 'mock', 'mockB', 'strategy'];
    const BANNED = [/מבחן/, /מחוננ/, /\bexam\b/i, /\bgifted\b/i];
    it.each([['he', he.prep], ['en', en.prep]])('%s has no exam / gifted wording', (_lang, prep) => {
        const tree: Record<string, unknown> = prep;
        for (const key of SUBTREES) {
            const strings = stringsOf(tree[key]);
            expect(strings.length, key).toBeGreaterThan(0);
            for (const s of strings) {
                for (const word of BANNED) expect(s, `${key}: ${s}`).not.toMatch(word);
            }
        }
    });
});

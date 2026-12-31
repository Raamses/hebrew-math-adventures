// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { useProfile } from '@/context/ProfileContext';
import i18n from '../../../i18n';
import { PrepProgressProvider } from '../context/PrepProgressContext';
import { loadPrepProgress } from '../engine/storage';
import { LearnRoute } from '../components/LearnRoute';
import type { PrepItem } from '../types';

const makeItem = (n: number, stem: string): PrepItem => ({
    id: `review-${n}`,
    kind: 'reading',
    section: 'reading',
    skill: 'literal',
    difficulty: 1,
    stem: { text: stem },
    options: ['נכון', 'שגוי א', 'שגוי ב', 'שגוי ג'],
    answerIndex: 0,
    explanation: 'הסבר קצר',
    source: 'procedural',
});

type ProfileCtx = ReturnType<typeof useProfile>;
const { fixtures, spies } = vi.hoisted(() => ({
    fixtures: { items: [] as PrepItem[] },
    spies: {
        logEvent: vi.fn(),
        addCoins: vi.fn<(amount: number) => void>(),
    },
}));

vi.mock('../engine/sections', async importOriginal => ({
    ...await importOriginal<typeof import('../engine/sections')>(),
    getSectionBuilder: () => () => fixtures.items,
}));
vi.mock('@/hooks/useAnalytics', () => ({ useAnalytics: () => ({ logEvent: spies.logEvent }) }));
vi.mock('@/hooks/useSoundManager', () => ({ useSoundManager: () => ({ playCorrect: vi.fn(), playWrong: vi.fn() }) }));
vi.mock('@/context/ProfileContext', () => ({
    useProfile: (): ProfileCtx => ({
        profile: { age: 8, mascotId: 'owl', settings: { soundGarden: false } },
        addCoins: spies.addCoins,
    }) as unknown as ProfileCtx,
}));

const STEM_A = 'מהו החתול הגדול?';
const STEM_B = 'מהו הכלב הקטן?';
const PROFILE_ID = 'review-kid';
const wrapper = ({ children }: { children: ReactNode }) => <PrepProgressProvider profileId={PROFILE_ID}>{children}</PrepProgressProvider>;

const choose = (i: number) => fireEvent.click(screen.getByTestId(`prep-option-${i}`));
const next = () => fireEvent.click(screen.getByTestId('prep-next'));
const answerRight = () => { choose(0); next(); };
/** W2.4b: the first wrong tap is only a retry; a second, different wrong tap records the miss. */
const answerMissed = () => { choose(1); choose(2); next(); };
const mount = (items: PrepItem[]) => {
    fixtures.items = items;
    render(<LearnRoute section="reading" onAgain={vi.fn()} onExit={vi.fn()} />, { wrapper });
};

let prevLanguage = 'he';
beforeAll(async () => {
    prevLanguage = i18n.language;
    await i18n.changeLanguage('he');
});
afterAll(async () => { await i18n.changeLanguage(prevLanguage); });
afterEach(() => {
    cleanup();
    localStorage.clear();
    spies.logEvent.mockClear();
    spies.addCoins.mockClear();
});

describe('Learn: review today\'s mistakes', () => {
    it('hides the review button when every item was answered right', () => {
        mount([makeItem(1, STEM_A), makeItem(2, STEM_B)]);
        answerRight();
        answerRight();
        expect(screen.getByTestId('prep-summary')).toBeTruthy();
        expect(screen.queryByTestId('prep-review-mistakes')).toBeNull();
        expect(spies.addCoins).toHaveBeenCalledTimes(1);
        expect(spies.addCoins).toHaveBeenCalledWith(2);
    });

    it('one miss: singular review pass skips duplicate session analytics/attempts and awards 1 coin per newly-correct answer', () => {
        mount([makeItem(1, STEM_A), makeItem(2, STEM_B)]);
        answerRight();
        answerMissed();
        expect(screen.getByTestId('prep-review-mistakes').textContent).toContain('נתרגל שוב את השאלה שטעינו בה');
        expect(spies.addCoins).toHaveBeenNthCalledWith(1, 1);

        fireEvent.click(screen.getByTestId('prep-review-mistakes'));
        expect(screen.queryByTestId('prep-summary')).toBeNull();
        expect(document.body.textContent).toContain('שאלה 1 מתוך 1');
        expect(document.body.textContent).toContain(STEM_B);
        expect(document.body.textContent).not.toContain(STEM_A);

        answerRight();
        expect(screen.getByTestId('prep-summary').textContent).toContain('ענית נכון על 1 מתוך 1');
        expect(screen.queryByTestId('prep-review-mistakes')).toBeNull();

        // F1.2: 1 coin on pass 1 (for STEM_A), 1 coin on review pass (for newly-correct STEM_B)
        expect(spies.addCoins).toHaveBeenCalledTimes(2);
        expect(spies.addCoins).toHaveBeenNthCalledWith(2, 1);

        // F1.1: single prep_session_start / prep_session_end pair across the whole sitting
        const eventNames = spies.logEvent.mock.calls.map(c => c[0]);
        expect(eventNames.filter(n => n === 'prep_session_start')).toHaveLength(1);
        expect(eventNames.filter(n => n === 'prep_session_end')).toHaveLength(1);

        // F1.3: review pass does not append a duplicate attempt or inflate stored accuracy
        const stored = loadPrepProgress(PROFILE_ID);
        expect(stored.attempts).toHaveLength(2);
        expect(stored.attempts.filter(a => a.itemId === 'review-2')).toHaveLength(1);
        expect(stored.attempts.find(a => a.itemId === 'review-2')?.correct).toBe(false);
    });

    it('two misses: plural button shows the count', () => {
        mount([makeItem(1, STEM_A), makeItem(2, STEM_B)]);
        answerMissed();
        answerMissed();
        const button = screen.getByTestId('prep-review-mistakes');
        expect(button.textContent).toContain('2');
        expect(button.textContent).toContain('השאלות שטעינו בהן');
        fireEvent.click(button);
        expect(document.body.textContent).toContain('שאלה 1 מתוך 2');
    });
});

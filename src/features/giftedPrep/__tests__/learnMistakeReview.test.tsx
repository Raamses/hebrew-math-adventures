// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import i18n from '../../../i18n';
import { PrepProgressProvider } from '../context/PrepProgressContext';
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

const { fixtures } = vi.hoisted(() => ({ fixtures: { items: [] as PrepItem[] } }));
vi.mock('../engine/sections', async importOriginal => ({
    ...await importOriginal<typeof import('../engine/sections')>(),
    getSectionBuilder: () => () => fixtures.items,
}));
vi.mock('@/hooks/useAnalytics', () => ({ useAnalytics: () => ({ logEvent: vi.fn() }) }));
vi.mock('@/hooks/useSoundManager', () => ({ useSoundManager: () => ({ playCorrect: vi.fn(), playWrong: vi.fn() }) }));

const STEM_A = 'מהו החתול הגדול?';
const STEM_B = 'מהו הכלב הקטן?';
const wrapper = ({ children }: { children: ReactNode }) => <PrepProgressProvider profileId="review-kid">{children}</PrepProgressProvider>;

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
});

describe('Learn: review today\'s mistakes', () => {
    it('hides the review button when every item was answered right', () => {
        mount([makeItem(1, STEM_A), makeItem(2, STEM_B)]);
        answerRight();
        answerRight();
        expect(screen.getByTestId('prep-summary')).toBeTruthy();
        expect(screen.queryByTestId('prep-review-mistakes')).toBeNull();
    });

    it('one miss: singular button restarts a fresh session with only the missed item', () => {
        mount([makeItem(1, STEM_A), makeItem(2, STEM_B)]);
        answerRight();
        answerMissed();
        expect(screen.getByTestId('prep-review-mistakes').textContent).toContain('נתרגל שוב את השאלה שטעינו בה');

        fireEvent.click(screen.getByTestId('prep-review-mistakes'));
        expect(screen.queryByTestId('prep-summary')).toBeNull();
        expect(document.body.textContent).toContain('שאלה 1 מתוך 1');
        expect(document.body.textContent).toContain(STEM_B);
        expect(document.body.textContent).not.toContain(STEM_A);

        answerRight();
        expect(screen.getByTestId('prep-summary').textContent).toContain('ענית נכון על 1 מתוך 1');
        expect(screen.queryByTestId('prep-review-mistakes')).toBeNull();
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

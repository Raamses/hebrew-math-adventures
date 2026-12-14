import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { PrepProgressProvider } from '../context/PrepProgressContext';
import { MockSectionB } from '../components/MockSectionB';
import { buildMockB, buildMockBAnswers, MOCK_PLAN_B, type MockPartB } from '../engine/mockB';
import { buildFigural, getSectionBuilder, stemKey, type SectionBuilder } from '../engine/sections';
import { exerciseItem } from '../engine/arithmetic';
import { loadPrepProgress } from '../engine/storage';
import { mulberry32 } from '../engine/prng';
import he from '@/i18n/locales/he.json';
import en from '@/i18n/locales/en.json';

vi.mock('@/hooks/useAnalytics', () => ({ useAnalytics: () => ({ logEvent: vi.fn() }) }));

const KID = 'mockb-kid';
const wrapper = ({ children }: { children: ReactNode }) => <PrepProgressProvider profileId={KID}>{children}</PrepProgressProvider>;
const items = [11, 12, 13, 14].map(s => ({ ...exerciseItem(s, 1), section: 'quant' as const }));
const part: MockPartB = { section: 'quant', example: exerciseItem(99, 1), items, seconds: 60 };
const click = (id: string) => fireEvent.click(screen.getByTestId(id));
const tick = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const attempts = () => loadPrepProgress(KID).attempts;

function setup() {
    const onDone = vi.fn();
    render(<MockSectionB part={part} partIndex={1} partCount={3} onDone={onDone} onQuit={vi.fn()} />, { wrapper });
    return onDone;
}
const startTimed = () => { click('prep-option-0'); click('prep-mockb-start'); };

describe('MOCK_PLAN_B and buildMockB', () => {
    it('plans verbal 10/420, quant 10/480, figural 8/420', () => {
        expect(MOCK_PLAN_B.map(p => [p.section, p.count, p.seconds])).toEqual([['verbal', 10, 420], ['quant', 10, 480], ['figural', 8, 420]]);
    });

    it('draws a fixed difficulty-1 example per section, never repeated in the timed items', () => {
        const expected = MOCK_PLAN_B.filter(p => getSectionBuilder(p.section)).map(p => p.section);
        const firstExamples = buildMockB(mulberry32(1), new Set()).map(p => p.example.id);
        for (let seed = 1; seed <= 12; seed++) {
            const parts = buildMockB(mulberry32(seed), new Set());
            expect(parts.map(p => p.section)).toEqual(expected);
            expect(parts.map(p => p.example.id)).toEqual(firstExamples);
            for (const p of parts) {
                const plan = MOCK_PLAN_B.find(m => m.section === p.section)!;
                expect(p.example.difficulty, p.section).toBe(1);
                expect(p.seconds).toBe(plan.seconds);
                expect(p.items.map(i => i.id)).not.toContain(p.example.id);
                expect(p.items.map(stemKey)).not.toContain(stemKey(p.example));
                if (p.section !== 'verbal') expect(p.items.length).toBe(plan.count);
                else expect(p.items.length).toBeLessThanOrEqual(plan.count);
            }
        }
    });

    it('leaves out sections without a builder or without items', () => {
        const builderOf = (s: string): SectionBuilder | undefined =>
            s === 'quant' ? () => [] : s === 'figural' ? buildFigural : undefined;
        expect(buildMockB(mulberry32(3), new Set(), builderOf).map(p => p.section)).toEqual(['figural']);
    });

    it('drops a timed item that repeats the example and still fills the count', () => {
        const echo: SectionBuilder = (_rng, n) => Array.from({ length: n }, (_, i) => ({ ...exerciseItem(i + 1, 1), section: 'quant' as const }));
        const [quant] = buildMockB(mulberry32(5), new Set(), s => (s === 'quant' ? echo : undefined));
        expect(quant.example.id).toBe(exerciseItem(1, 1).id);
        expect(quant.items).toHaveLength(10);
        expect(quant.items.map(i => i.id)).not.toContain(quant.example.id);
    });

    it('maps choices to answers, blanks as null and not correct', () => {
        const answers = buildMockBAnswers(items, [items[0].answerIndex, null]);
        expect(answers[0]).toEqual({ itemId: items[0].id, chosen: items[0].answerIndex, correct: true });
        expect(answers.slice(1).every(a => a.chosen === null && !a.correct)).toBe(true);
    });
});

describe('MockSectionB', () => {
    beforeEach(() => { localStorage.clear(); vi.useFakeTimers(); });
    afterEach(() => vi.useRealTimers());

    it('example is untimed, shows the explanation, records nothing, and Start opens the timed part', () => {
        const onDone = setup();
        tick(10 * 60_000);
        expect(onDone).not.toHaveBeenCalled();
        expect(screen.getByTestId('prep-timer').textContent).toContain('1:00');
        expect(screen.queryByTestId('prep-mockb-explanation')).toBeNull();
        click('prep-option-2');
        expect(screen.getByTestId('prep-mockb-explanation')).toBeTruthy();
        expect(attempts()).toHaveLength(0);
        click('prep-mockb-start');
        expect(screen.getByTestId('prep-mockb-strip').getAttribute('dir')).toBe('rtl');
        expect(screen.queryByTestId('prep-mockb-example-badge')).toBeNull();
    });

    it('RTL strip: skip ahead, come back, change an answer', () => {
        const onDone = setup();
        startTimed();
        click('prep-mockb-nav-2');
        expect(screen.getByTestId('prep-mockb-nav-2').getAttribute('aria-current')).toBe('step');
        click('prep-option-1');
        expect(screen.getByTestId('prep-mockb-nav-2').getAttribute('data-answered')).toBe('true');
        expect(screen.getByTestId('prep-mockb-nav-1').getAttribute('data-answered')).toBe('false');
        click('prep-mockb-nav-0');
        expect(screen.getByTestId('prep-mockb-nav-0').getAttribute('aria-current')).toBe('step');
        click('prep-option-0');
        click('prep-mockb-nav-2');
        click('prep-option-3');
        for (const i of [1, 3]) { click(`prep-mockb-nav-${i}`); click('prep-option-0'); }
        expect(screen.getByTestId('prep-mockb-next').hasAttribute('disabled')).toBe(true);
        click('prep-mockb-finish');
        expect(screen.queryByTestId('prep-mockb-blanks-dialog')).toBeNull();
        expect(onDone).toHaveBeenCalledTimes(1);
        const [answers] = onDone.mock.calls[0] as [{ chosen: number | null }[], number];
        expect(answers.map(a => a.chosen)).toEqual([0, 0, 3, 0]);
    });

    it('finish with blanks asks first; go back keeps the part open; finish anyway records blanks once', () => {
        const onDone = setup();
        startTimed();
        click('prep-option-0');
        tick(5_000);
        click('prep-mockb-finish');
        expect(screen.getByTestId('prep-mockb-blanks-dialog').textContent).toContain('3');
        click('prep-mockb-go-back');
        expect(screen.queryByTestId('prep-mockb-blanks-dialog')).toBeNull();
        expect(screen.getByTestId('prep-mockb-strip')).toBeTruthy();
        expect(onDone).not.toHaveBeenCalled();
        click('prep-mockb-finish');
        click('prep-mockb-finish-anyway');
        tick(2 * 60_000);
        expect(onDone).toHaveBeenCalledTimes(1);
        const [answers, used] = onDone.mock.calls[0] as [{ chosen: number | null; correct: boolean }[], number];
        expect(used).toBe(5);
        expect(answers.slice(1)).toEqual(items.slice(1).map(i => ({ itemId: i.id, chosen: null, correct: false })));
        const log = attempts();
        expect(log.map(a => a.itemId)).toEqual(items.map(i => i.id));
        expect(log.map(a => a.itemId)).not.toContain(part.example.id);
        expect(log[1]).toMatchObject({ correct: false, answer: items[1].options[items[1].answerIndex] });
        expect(log[1]).not.toHaveProperty('chosen');
    });

    it('expiry ends the part with the full time and blanks; pause freezes the timer', () => {
        const onDone = setup();
        startTimed();
        click('prep-option-0');
        tick(10_000);
        click('prep-pause');
        tick(5 * 60_000);
        expect(onDone).not.toHaveBeenCalled();
        expect(screen.getByTestId('prep-timer').textContent).toContain('0:50');
        click('prep-resume');
        tick(51_000);
        expect(onDone).toHaveBeenCalledTimes(1);
        const [answers, used] = onDone.mock.calls[0] as [{ chosen: number | null }[], number];
        expect(used).toBe(60);
        expect(answers.map(a => a.chosen)).toEqual([0, null, null, null]);
        expect(attempts()).toHaveLength(4);
    });

    it('timer is calm: aria-live off, LTR-isolated digits, no red or flashing', () => {
        setup();
        startTimed();
        tick(55_000);
        const timer = screen.getByTestId('prep-timer');
        expect(timer.getAttribute('aria-live')).toBe('off');
        expect(timer.querySelector('[dir="ltr"]')).toBeTruthy();
        const classes = [timer, ...Array.from(timer.querySelectorAll('*'))].map(el => el.getAttribute('class') ?? '').join(' ');
        expect(classes).not.toMatch(/bg-red|text-red|bg-amber|text-amber|rose|destructive|animate-pulse/);
    });
});

describe('prep.mockB copy', () => {
    const FORBIDDEN = ['מחוננים', 'gifted', 'אחוזון', 'percentile', 'נכשל', 'עובר', 'pass', 'fail', 'ציון', 'rank'];
    it('he and en have the same keys and no labels or grading words', () => {
        expect(Object.keys(en.prep.mockB).sort()).toEqual(Object.keys(he.prep.mockB).sort());
        for (const text of [...Object.values(he.prep.mockB), ...Object.values(en.prep.mockB)]) {
            for (const word of FORBIDDEN) expect(text.toLowerCase(), text).not.toContain(word);
        }
        expect(he.prep.mockB.blanksLeft).toContain('{{count}}');
        expect(en.prep.mockB.blanksLeft).toContain('{{count}}');
    });
});

import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { PrepProgressProvider } from '../context/PrepProgressContext';
import { MockSectionB } from '../components/MockSectionB';
import type { SessionAnswer } from '../hooks/usePrepSession';
import { buildMockB, buildMockBAnswers, drawExample, MOCK_PLAN_B, mockBAttempts, type MockPartB } from '../engine/mockB';
import { buildFigural, getSectionBuilder, stemKey, type SectionBuilder } from '../engine/sections';
import { exerciseItem } from '../engine/arithmetic';
import { loadPrepProgress } from '../engine/storage';
import { mulberry32 } from '../engine/prng';
import he from '@/i18n/locales/he.json';
import en from '@/i18n/locales/en.json';

const { logEvent } = vi.hoisted(() => ({ logEvent: vi.fn<(name: string, params?: object) => void>() }));
vi.mock('@/hooks/useAnalytics', () => ({ useAnalytics: () => ({ logEvent }) }));

const KID = 'mockb-kid';
const wrapper = ({ children }: { children: ReactNode }) => <PrepProgressProvider profileId={KID}>{children}</PrepProgressProvider>;
const items = [11, 12, 13, 14].map(s => ({ ...exerciseItem(s, 1), section: 'quant' as const }));
const part: MockPartB = { section: 'quant', example: exerciseItem(99, 1), items, seconds: 60 };
const tid = (id: string) => screen.getByTestId(id);
const none = (id: string) => expect(screen.queryByTestId(id)).toBeNull();
const clicks = (...ids: string[]) => ids.forEach(id => fireEvent.click(tid(id)));
const answer = (i: number, opt = 0) => clicks(`prep-mockb-nav-${i}`, `prep-option-${opt}`);
const tick = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const progress = () => loadPrepProgress(KID);
/** [attempt rows stored, prep_item_answered events sent] */
const logged = () => [progress().attempts.length, logEvent.mock.calls.filter(([name]) => name === 'prep_item_answered').length];
/** `len` exercise items (seeds 1…len) with the difficulty `d(i)` gives each position. */
const deck = (len: number, d: (i: number) => 1 | 2) => Array.from({ length: len }, (_, i) => exerciseItem(i + 1, d(i)));

/** Renders a section; by default answers the example and opens the timed items. */
function setup(p: MockPartB = part, stop: 'example' | 'timed' = 'timed') {
    const onDone = vi.fn<(answers: readonly SessionAnswer[], usedSeconds: number) => void>();
    render(<MockSectionB part={p} partIndex={1} partCount={3} onDone={onDone} onQuit={vi.fn()} />, { wrapper });
    if (stop === 'timed') clicks('prep-option-0', 'prep-mockb-start');
    return onDone;
}
/** Every onDone call as [chosen per item, seconds used]. */
const doneCalls = (onDone: ReturnType<typeof setup>) => onDone.mock.calls.map(([a, used]) => [a.map(x => x.chosen), used]);

describe('MOCK_PLAN_B and buildMockB', () => {
    it('plans verbal 10/420, quant 10/480, figural 8/420', () => {
        expect(MOCK_PLAN_B.map(p => [p.section, p.count, p.seconds])).toEqual([['verbal', 10, 420], ['quant', 10, 480], ['figural', 8, 420]]);
    });
    it('draws a fixed difficulty-1 example per section, never repeated in the timed items', () => {
        const expected = MOCK_PLAN_B.filter(p => getSectionBuilder(p.section)).map(p => p.section);
        const firstExamples = buildMockB(mulberry32(1), new Set()).map(p => p.example.id);
        for (let seed = 1; seed <= 12; seed++) {
            const parts = buildMockB(mulberry32(seed), new Set());
            expect([parts.map(p => p.section), parts.map(p => p.example.id)]).toEqual([expected, firstExamples]);
            for (const p of parts) {
                const plan = MOCK_PLAN_B.find(m => m.section === p.section)!;
                expect([p.example.difficulty, p.seconds], p.section).toEqual([1, plan.seconds]);
                expect(p.items.map(i => i.id)).not.toContain(p.example.id);
                expect(p.items.map(stemKey)).not.toContain(stemKey(p.example));
                if (p.section !== 'verbal') expect(p.items.length).toBe(plan.count);
                else expect(p.items.length).toBeLessThanOrEqual(plan.count);
            }
        }
    });
    it('drawExample searches 50 candidates for difficulty 1, else falls back to the first item', () => {
        expect(drawExample('verbal', (_rng, n) => deck(n, i => (i === 40 ? 1 : 2)))?.id).toBe(exerciseItem(41, 1).id);
        const fallback = drawExample('quant', (_rng, n) => deck(n, () => 2));
        expect([fallback?.id, fallback?.difficulty]).toEqual([exerciseItem(1, 2).id, 2]);
        expect(drawExample('figural', () => [])).toBeUndefined();
    });
    it('leaves out sections without a builder or without items', () => {
        const builderOf = (s: string): SectionBuilder | undefined => (s === 'quant' ? () => [] : s === 'figural' ? buildFigural : undefined);
        expect(buildMockB(mulberry32(3), new Set(), builderOf).map(p => p.section)).toEqual(['figural']);
    });
    it('drops a timed item that repeats the example and still fills the count', () => {
        const echo: SectionBuilder = (_rng, n) => Array.from({ length: n }, (_, i) => ({ ...exerciseItem(i + 1, 1), section: 'quant' as const }));
        const [quant] = buildMockB(mulberry32(5), new Set(), s => (s === 'quant' ? echo : undefined));
        expect([quant.example.id, quant.items.length]).toEqual([exerciseItem(1, 1).id, 10]);
        expect(quant.items.map(i => i.id)).not.toContain(quant.example.id);
    });
    it('answers keep blanks (null, not correct); attempt rows are answered items only', () => {
        const answers = buildMockBAnswers(items, [items[0].answerIndex, null]);
        expect(answers[0]).toEqual({ itemId: items[0].id, chosen: items[0].answerIndex, correct: true });
        expect(answers.slice(1).every(a => a.chosen === null && !a.correct)).toBe(true);
        const rows = mockBAttempts(items, [items[0].answerIndex, null, (items[2].answerIndex + 1) % 4, null], [100, 200, 300, 400], 7);
        expect(rows.map(r => [r.itemId, r.ms, r.correct])).toEqual([[items[0].id, 100, true], [items[2].id, 300, false]]);
        expect(rows[1]).toMatchObject({ answer: items[2].options[items[2].answerIndex] });
    });
});

describe('MockSectionB', () => {
    beforeEach(() => { localStorage.clear(); logEvent.mockClear(); vi.useFakeTimers(); });
    afterEach(() => vi.useRealTimers());
    it('example: no clock, explanation, nothing recorded; Start opens the RTL strip with the clock', () => {
        const onDone = setup(part, 'example');
        tick(10 * 60_000);
        expect(onDone).not.toHaveBeenCalled();
        ['prep-timer', 'prep-mockb-explanation'].forEach(none);
        clicks('prep-option-2');
        expect(tid('prep-mockb-explanation')).toBeTruthy();
        clicks('prep-mockb-start');
        expect(logged()).toEqual([0, 0]);
        const strip = tid('prep-mockb-strip');
        expect([strip.getAttribute('dir'), strip.getAttribute('aria-label')]).toEqual(['rtl', he.prep.sections.quant]);
        expect(strip.querySelector('button')?.getAttribute('data-testid')).toBe('prep-mockb-nav-0');
        expect(tid('prep-timer').textContent).toContain('1:00');
        none('prep-mockb-example-badge');
    });
    it('renders a real buildMockB part: example first, then one strip cell per timed item', () => {
        const real = buildMockB(mulberry32(1), new Set())[0];
        setup(real, 'example');
        expect([tid('prep-mockb-example-badge'), tid('prep-mockb-example-hint')]).toHaveLength(2);
        clicks('prep-option-0', 'prep-mockb-start');
        expect(tid('prep-mockb-strip').querySelectorAll('button')).toHaveLength(real.items.length);
    });
    it('RTL strip: skip ahead, come back, change an answer; answered cells say so without colour', () => {
        const onDone = setup();
        clicks('prep-mockb-nav-2');
        expect(tid('prep-mockb-nav-2').getAttribute('aria-current')).toBe('step');
        clicks('prep-option-1');
        const [nav1, nav2] = [tid('prep-mockb-nav-1'), tid('prep-mockb-nav-2')];
        expect([nav2.getAttribute('data-answered'), nav2.getAttribute('aria-label'), nav1.getAttribute('data-answered'), nav1.getAttribute('aria-label')])
            .toEqual(['true', he.prep.mockB.navAnswered.replace('{{n}}', '3'), 'false', he.prep.mockB.navOpen.replace('{{n}}', '2')]);
        expect(tid('prep-mockb-check-2').textContent).toBe('✓');
        none('prep-mockb-check-1');
        answer(0);
        expect(tid('prep-mockb-nav-0').getAttribute('aria-current')).toBe('step');
        answer(2, 3); answer(1); answer(3);
        expect(tid('prep-mockb-next').hasAttribute('disabled')).toBe(true);
        clicks('prep-mockb-finish');
        none('prep-mockb-blanks-dialog');
        expect(doneCalls(onDone)).toEqual([[[0, 0, 3, 0], 0]]);
        expect(logged()).toEqual([4, 4]);
    });
    it('blanks: asks first, focuses Go back; Finish anyway scores blanks but never logs them', () => {
        const onDone = setup();
        clicks('prep-option-0'); tick(5_000); clicks('prep-mockb-finish');
        expect(tid('prep-mockb-blanks-dialog').textContent).toContain('3');
        expect(document.activeElement).toBe(tid('prep-mockb-go-back'));
        clicks('prep-mockb-go-back');
        none('prep-mockb-blanks-dialog');
        expect(onDone).not.toHaveBeenCalled();
        clicks('prep-mockb-finish', 'prep-mockb-finish-anyway'); tick(2 * 60_000);
        expect(onDone.mock.calls.map(([a, used]) => [a.slice(1), used]))
            .toEqual([[items.slice(1).map(i => ({ itemId: i.id, chosen: null, correct: false })), 5]]);
        expect([progress().attempts.map(a => a.itemId), progress().seenIds]).toEqual([[items[0].id], [items[0].id]]);
        expect(logged()).toEqual([1, 1]);
    });
    it('one blank uses the singular copy; answering it closes the dialog', () => {
        setup(); [0, 1, 2].forEach(i => answer(i));
        clicks('prep-mockb-finish');
        expect(tid('prep-mockb-blanks-dialog').textContent).toContain(he.prep.mockB.blanksLeft_one);
        answer(3);
        none('prep-mockb-blanks-dialog');
    });
    it('expiry ends the part with the full time and blanks; pause freezes the timer', () => {
        const onDone = setup();
        clicks('prep-option-0'); tick(10_000); clicks('prep-pause'); tick(5 * 60_000);
        expect(onDone).not.toHaveBeenCalled();
        expect(tid('prep-timer').textContent).toContain('0:50');
        clicks('prep-resume'); tick(51_000);
        expect(doneCalls(onDone)).toEqual([[[0, null, null, null], 60]]);
        expect(logged()).toEqual([1, 1]);
    });
    it('per-item ms excludes pause time and adds up across visits', () => {
        setup(); tick(3_000); clicks('prep-option-0', 'prep-mockb-nav-1');
        tick(2_000); clicks('prep-option-1', 'prep-mockb-nav-0');
        tick(1_000); clicks('prep-pause'); tick(30_000); clicks('prep-resume'); tick(500);
        clicks('prep-mockb-finish', 'prep-mockb-finish-anyway');
        expect(progress().attempts.map(a => [a.itemId, a.ms])).toEqual([[items[0].id, 4_500], [items[1].id, 2_000]]);
    });
    it('expiry while the blanks dialog is open submits exactly once with the full time', () => {
        const onDone = setup();
        clicks('prep-option-0', 'prep-mockb-finish');
        const anyway = tid('prep-mockb-finish-anyway');
        act(() => { vi.advanceTimersByTime(61_000); fireEvent.click(anyway); });
        tick(60_000);
        expect(doneCalls(onDone)).toEqual([[[0, null, null, null], part.seconds]]);
        none('prep-mockb-blanks-dialog');
        expect(logged()).toEqual([1, 1]);
    });
    it('timer is calm: aria-live off, LTR-isolated digits, neutral colours, no flashing', () => {
        setup(); tick(55_000);
        const timer = tid('prep-timer');
        expect([timer.getAttribute('aria-live'), timer.querySelectorAll('[dir="ltr"]').length]).toEqual(['off', 1]);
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
        expect([he.prep.mockB.blanksLeft, en.prep.mockB.blanksLeft].every(s => s.includes('{{count}}'))).toBe(true);
    });
});

// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import i18n from '../../../i18n';
import { derivePrepMockSummaries, derivePrepTrainingSessions } from '../engine/progress';
import { emptyPrepProgress, recordAttempt, recordMock } from '../engine/storage';
import { PrepProgressPanel } from '../components/PrepProgressPanel';
import type { PrepAttempt, PrepMockResult, PrepProgressState, PrepSection, SkillTag } from '../types';

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const T = Date.UTC(2026, 11, 20, 9, 0);

function attempt(overrides: Partial<PrepAttempt> = {}): PrepAttempt {
    return { itemId: 'i', section: 'math', skill: 'add', correct: true, ms: 1000, at: T, mode: 'learn', ...overrides };
}

const SKILL: Readonly<Record<PrepSection, SkillTag>> = {
    reading: 'literal', language: 'vocabulary', math: 'add', verbal: 'word-meaning', quant: 'number-pattern', figural: 'figure-series',
};

const practice = (s: PrepProgressState, attempts: readonly PrepAttempt[]): PrepProgressState => attempts.reduce(recordAttempt, s);

/** Plays a mock like the app: one `mode: 'mock'` recordAttempt per answer (key order, 20 s apart, ending before `at`), then recordMock. */
function playMock(s: PrepProgressState, at: number, sections: PrepMockResult['sections']): PrepProgressState {
    const answers = (Object.keys(sections) as PrepSection[]).flatMap(section => {
        const e = sections[section];
        return e ? Array.from({ length: e.answered }, (_, i) => ({ section, correct: i < e.correct })) : [];
    });
    const played = practice(s, answers.map((a, i) => attempt({
        itemId: `mock-${at}-${i}`, section: a.section, skill: SKILL[a.section], correct: a.correct,
        at: at - (answers.length - i) * 20_000, mode: 'mock',
    })));
    return recordMock(played, { at, sections });
}

/** Stage A the day before (language total 0 -> left out); Stage B two days later, quant listed before verbal on purpose. */
const MOCK_A_AT = T - DAY;
const MOCK_A: PrepMockResult['sections'] = {
    math: { answered: 10, correct: 8, total: 10 }, language: { answered: 0, correct: 0, total: 0 }, reading: { answered: 5, correct: 5, total: 5 },
};
const MOCK_B_AT = T + 2 * DAY;
const MOCK_B: PrepMockResult['sections'] = { quant: { answered: 10, correct: 9, total: 10 }, verbal: { answered: 8, correct: 6, total: 10 } };

/** 4 sessions: math x3 (15m gaps), math after a 16m gap, verbal x2, math after a section change. */
const ATTEMPTS: readonly PrepAttempt[] = [
    attempt({ at: T + 44 * MIN, ms: 900 }), attempt({ at: T, ms: 1000 }),
    attempt({ at: T + 15 * MIN, ms: 3000, correct: false }), attempt({ at: T + 25 * MIN, ms: 2000 }),
    attempt({ at: T + 41 * MIN, ms: 4000 }),
    attempt({ section: 'verbal', skill: 'word-meaning', at: T + 42 * MIN, ms: 1500 }),
    attempt({ section: 'verbal', skill: 'word-meaning', at: T + 43 * MIN, ms: 2500, correct: false }),
];

/** Mock A, then practice, then mock B: every mock answer is in `attempts`, as in a real log. */
const FULL = playMock(practice(playMock(emptyPrepProgress(), MOCK_A_AT, MOCK_A), ATTEMPTS), MOCK_B_AT, MOCK_B);

/** F1.1: a Learn verbal session (ends 20 min before the mock), then a Stage-B mock (verbal 2, quant 1). */
const M = T + 5 * DAY;
const LEARN: readonly PrepAttempt[] = [
    attempt({ section: 'verbal', skill: 'word-meaning', at: M - 25 * MIN, ms: 2000 }),
    attempt({ section: 'verbal', skill: 'word-meaning', at: M - 22 * MIN, ms: 3000, correct: false }),
    attempt({ section: 'verbal', skill: 'word-meaning', at: M - 20 * MIN, ms: 4000 }),
];
const REGRESSION = playMock(practice(emptyPrepProgress(), LEARN), M, { verbal: { answered: 2, correct: 1, total: 3 }, quant: { answered: 1, correct: 1, total: 2 } });

/** F2.1: Stage-A mock (math answered 1 of 2) plus a blank Next (not in `answered`), after a Learn math attempt 5 min earlier. */
const A = T + 10 * DAY;
const STAGE_A_BLANK = recordAttempt(
    playMock(practice(emptyPrepProgress(), [attempt({ at: A - 5 * MIN })]), A, { math: { answered: 1, correct: 1, total: 2 } }),
    attempt({ itemId: 'blank', correct: false, ms: 0, at: A - 10_000, mode: 'mock' }));

let prevLanguage = 'he';
beforeAll(async () => {
    prevLanguage = i18n.language;
    await i18n.changeLanguage('he');
});
afterAll(async () => {
    await i18n.changeLanguage(prevLanguage);
});

describe('PA-1 derivePrepMockSummaries', () => {
    it('lists mocks newest first with track, totals, skipped and ordered section stats', () => {
        const [b, a] = derivePrepMockSummaries(FULL);
        expect(b).toEqual({
            at: MOCK_B_AT, track: 'stageB', answered: 18, correct: 15, total: 20, skipped: 2, accuracy: 75,
            sections: [
                { section: 'verbal', answered: 8, correct: 6, total: 10, accuracy: 60 },
                { section: 'quant', answered: 10, correct: 9, total: 10, accuracy: 90 },
            ],
        });
        expect(a).toEqual({
            at: MOCK_A_AT, track: 'stageA', answered: 15, correct: 13, total: 15, skipped: 0, accuracy: 87,
            sections: [
                { section: 'reading', answered: 5, correct: 5, total: 5, accuracy: 100 },
                { section: 'math', answered: 10, correct: 8, total: 10, accuracy: 80 },
            ],
        });
    });

    it('is empty without mocks, and drops a mock whose sections all have total 0 (F1.6)', () => {
        expect(derivePrepMockSummaries(emptyPrepProgress())).toEqual([]);
        const zero = recordMock(emptyPrepProgress(), { at: T, sections: { math: { answered: 0, correct: 0, total: 0 } } });
        expect(derivePrepMockSummaries(recordMock(zero, { at: T + MIN, sections: {} }))).toEqual([]);
    });
});

describe('PA-1 derivePrepTrainingSessions', () => {
    it('groups by section within the gap, splits on gap or section change, newest first, without mock answers', () => {
        const sessions = derivePrepTrainingSessions(FULL);
        expect(sessions.map(s => s.id)).toEqual([
            `math-${T + 44 * MIN}`, `verbal-${T + 42 * MIN}`, `math-${T + 41 * MIN}`, `math-${T}`,
        ]);
        expect(sessions[1]).toEqual({
            id: `verbal-${T + 42 * MIN}`, at: T + 43 * MIN, section: 'verbal', attempts: 2, correct: 1, accuracy: 50, medianMs: 2000,
        });
        expect(sessions[3]).toEqual({
            id: `math-${T}`, at: T + 25 * MIN, section: 'math', attempts: 3, correct: 2, accuracy: 67, medianMs: 2000,
        });
        expect(sessions[2]).toMatchObject({ attempts: 1, accuracy: 100, medianMs: 4000 });
    });

    it('respects custom gap and cap', () => {
        expect(derivePrepTrainingSessions(FULL, undefined, 2).map(s => s.section)).toEqual(['math', 'verbal']);
        expect(derivePrepTrainingSessions(FULL, 60 * MIN)).toHaveLength(3);
        expect(derivePrepTrainingSessions(emptyPrepProgress())).toEqual([]);
    });

    it('F1.1: excludes all mock answers and keeps the earlier Learn session of the same section', () => {
        expect(REGRESSION.attempts).toHaveLength(6);
        expect(derivePrepTrainingSessions(REGRESSION)).toEqual([{
            id: `verbal-${M - 25 * MIN}`, at: M - 20 * MIN, section: 'verbal', attempts: 3, correct: 2, accuracy: 67, medianMs: 3000,
        }]);
    });

    it('F2.1: excludes Stage-A mock answers incl. a blank Next and keeps the earlier Learn session', () => {
        expect(STAGE_A_BLANK.attempts.filter(a => a.mode === 'mock')).toHaveLength(2);
        expect(derivePrepTrainingSessions(STAGE_A_BLANK)).toEqual([{
            id: `math-${A - 5 * MIN}`, at: A - 5 * MIN, section: 'math', attempts: 1, correct: 1, accuracy: 100, medianMs: 1000,
        }]);
    });

    it('keeps legacy untagged attempts (mode undefined) visible (backfill tracked in PA-3/legacy follow-up)', () => {
        const legacy: PrepAttempt = { itemId: 'old', section: 'math', skill: 'add', correct: true, ms: 1000, at: T };
        const state = { ...emptyPrepProgress(), attempts: [legacy, attempt({ at: T + MIN, mode: 'mock' })] };
        expect(derivePrepTrainingSessions(state)).toMatchObject([{ id: `math-${T}`, attempts: 1, accuracy: 100 }]);
    });
});
describe('PA-1 PrepProgressPanel history', () => {
    it('renders both mock cards, section scores, skipped count and training rows in Hebrew', () => {
        render(<PrepProgressPanel progress={FULL} />);
        expect(screen.getByText(/מבחני ניסיון/)).toBeTruthy();
        expect(screen.getByText(/אימונים אחרונים/)).toBeTruthy();
        const cards = screen.getAllByTestId('prep-mock-card');
        expect(cards.map(c => c.getAttribute('data-track'))).toEqual(['stageB', 'stageA']);
        const stageB = within(cards[0]);
        expect(stageB.getByText('שלב ב׳')).toBeTruthy();
        expect(stageB.getByTestId('prep-mock-skipped').textContent).toBe('דולגו: 2');
        expect(cards[0].textContent).toContain('15/20');
        expect(stageB.getByTestId('prep-mock-score').textContent).toBe('75%');
        const chips = stageB.getAllByTestId('prep-mock-section-stat');
        expect(chips.map(c => c.getAttribute('data-section'))).toEqual(['verbal', 'quant']);
        expect(chips[0].textContent).toBe('חשיבה מילולית: 6/10 (60%)');
        const stageA = within(cards[1]);
        expect(stageA.getByText('שלב א׳')).toBeTruthy();
        expect(stageA.queryByTestId('prep-mock-skipped')).toBeNull();
        expect(stageA.getAllByTestId('prep-mock-section-stat')[1].textContent).toBe('חשבון: 8/10 (80%)');
        const rows = screen.getAllByTestId('prep-training-session');
        expect(rows.map(r => r.getAttribute('data-section'))).toEqual(['math', 'verbal', 'math', 'math']);
        expect(rows[1].textContent).toContain('חשיבה מילולית');
        expect(rows[1].textContent).toContain('1/2');
        expect(rows[1].textContent).toContain('50%');
        expect(rows[1].textContent).toContain('2.0 שנ׳');
    });
    it('F1.1: shows the mock card once and never repeats its answers as training rows', () => {
        render(<PrepProgressPanel progress={REGRESSION} />);
        expect(within(screen.getByTestId('prep-mock-history')).getAllByTestId('prep-mock-card')).toHaveLength(1);
        const rows = within(screen.getByTestId('prep-training-history')).getAllByTestId('prep-training-session');
        expect(rows.map(r => r.getAttribute('data-section'))).toEqual(['verbal']);
        expect(rows[0].textContent).toContain('2/3');
    });
    it('shows the mock card and hides by-type section for a timed-out mock with zero attempts', () => {
        const timedOut = recordMock(emptyPrepProgress(), { at: MOCK_B_AT, sections: { math: { answered: 0, correct: 0, total: 10 } } });
        render(<PrepProgressPanel progress={timedOut} />);
        expect(screen.queryByTestId('prep-progress-empty')).toBeNull();
        expect(within(screen.getByTestId('prep-mock-history')).getAllByTestId('prep-mock-card')).toHaveLength(1);
        expect(screen.queryByText('לפי סוג שאלה')).toBeNull();
        expect(within(screen.getByTestId('prep-training-history')).getByText('עדיין אין אימונים.')).toBeTruthy();
    });
    it('shows noMocks message for a practice-only profile', () => {
        const learnOnly = recordAttempt(emptyPrepProgress(), attempt({ at: T, mode: 'learn' }));
        render(<PrepProgressPanel progress={learnOnly} />);
        expect(within(screen.getByTestId('prep-mock-history')).getByText('עדיין לא הושלם מבחן ניסיון.')).toBeTruthy();
    });
});

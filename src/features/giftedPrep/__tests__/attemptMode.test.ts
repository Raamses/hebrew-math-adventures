// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { PrepAttempt, PrepItem, PrepProgressState } from '../types';
import { mockBAttempts } from '../engine/mockB';
import { emptyPrepProgress, migratePrepProgress } from '../engine/storage';
import { usePrepSession } from '../hooks/usePrepSession';

const { addAttempt, itemAnswered } = vi.hoisted(() => ({ addAttempt: vi.fn(), itemAnswered: vi.fn() }));
vi.mock('../context/PrepProgressContext', () => ({ usePrepProgress: () => ({ addAttempt }) }));
vi.mock('../hooks/usePrepAnalytics', () => ({ usePrepAnalytics: () => ({ itemAnswered }) }));

const makeItem = (n: number): PrepItem => ({
    id: `item-${n}`, kind: 'reading', section: 'reading', skill: 'literal', difficulty: 1,
    stem: { text: `שאלה ${n}` }, options: ['א', 'ב', 'ג', 'ד'], answerIndex: 1,
    explanation: '', source: 'bank',
});
const items: readonly PrepItem[] = [makeItem(1), makeItem(2), makeItem(3)];

beforeEach(() => { addAttempt.mockClear(); itemAnswered.mockClear(); });

describe('PrepAttempt.mode stamping', () => {
    it('mockBAttempts stamps mode "mock" on every answered attempt', () => {
        const rows = mockBAttempts(items, [1, 0, null], [1000, 2000, 3000], 42);
        expect(rows).toHaveLength(2);
        expect(rows.every(r => r.mode === 'mock')).toBe(true);
    });

    it('usePrepSession(items, "learn") logs attempts with mode "learn"', () => {
        const { result } = renderHook(() => usePrepSession(items, 'learn'));
        act(() => { result.current.answer(1); });
        expect(addAttempt).toHaveBeenCalledTimes(1);
        expect(addAttempt).toHaveBeenCalledWith(expect.objectContaining({ itemId: 'item-1', correct: true, mode: 'learn' }));
    });

    it('usePrepSession(items, "mock") stamps mode "mock" for a chosen answer and a blank Next', () => {
        const { result } = renderHook(() => usePrepSession(items, 'mock'));
        act(() => { result.current.answer(0); });
        act(() => { result.current.next(); });
        act(() => { result.current.answer(null); });
        expect(addAttempt).toHaveBeenCalledTimes(2);
        expect(addAttempt).toHaveBeenNthCalledWith(1, expect.objectContaining({ itemId: 'item-1', correct: false, mode: 'mock' }));
        expect(addAttempt).toHaveBeenNthCalledWith(2, expect.objectContaining({ itemId: 'item-2', correct: false, mode: 'mock' }));
    });
});

describe('migratePrepProgress keeps mode-tagged and legacy attempts', () => {
    it('preserves learn, mock and untagged v1 attempts without wiping the log', () => {
        const base = { section: 'reading', skill: 'literal', correct: true, ms: 900, at: 1 } as const;
        const attempts: readonly PrepAttempt[] = [
            { ...base, itemId: 'a', mode: 'learn' },
            { ...base, itemId: 'b', mode: 'mock' },
            { ...base, itemId: 'c' },
        ];
        const stored: PrepProgressState = { ...emptyPrepProgress(), attempts };
        const migrated = migratePrepProgress(JSON.parse(JSON.stringify(stored)) as unknown);
        expect(migrated.attempts).toHaveLength(3);
        expect(migrated.attempts.map(a => a.mode)).toEqual(['learn', 'mock', undefined]);
        expect(migrated.attempts[2].mode).toBeUndefined();
    });
});

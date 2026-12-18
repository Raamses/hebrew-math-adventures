import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { PrepProgressProvider, usePrepProgress } from '../context/PrepProgressContext';
import { MockRoute } from '../components/MockRoute';
import { emptyPrepProgress, loadPrepProgress, migratePrepProgress, savePrepProgress } from '../engine/storage';

vi.mock('@/hooks/useAnalytics', () => ({ useAnalytics: () => ({ logEvent: vi.fn() }) }));

const KID = 'strategy-gate-kid';
const wrapper = ({ children }: { children: ReactNode }) => <PrepProgressProvider profileId={KID}>{children}</PrepProgressProvider>;
const tid = (id: string) => screen.getByTestId(id);
const none = (id: string) => expect(screen.queryByTestId(id)).toBeNull();
const clicks = (...ids: string[]) => ids.forEach(id => fireEvent.click(tid(id)));
const renderMockB = () => render(<MockRoute track="stageB" onAgain={vi.fn()} onExit={vi.fn()} />, { wrapper });

describe('strategySeen persistence', () => {
    beforeEach(() => localStorage.clear());

    it('save -> load round-trips true, false and absent (undefined); non-boolean is stripped', () => {
        [true, false].forEach(seen => {
            savePrepProgress(KID, { ...emptyPrepProgress(), strategySeen: seen });
            expect(loadPrepProgress(KID).strategySeen).toBe(seen);
        });
        savePrepProgress(KID, emptyPrepProgress());
        expect(loadPrepProgress(KID).strategySeen).toBeUndefined();
        expect('strategySeen' in loadPrepProgress(KID)).toBe(false);
        const migrated = migratePrepProgress({ ...emptyPrepProgress(), strategySeen: 'yes' });
        expect(migrated.strategySeen).toBeUndefined();
        expect('strategySeen' in migrated).toBe(false);
    });

    it('keeps the other optional flags alongside strategySeen', () => {
        const migrated = migratePrepProgress({ ...emptyPrepProgress(), niqqud: false, readAloud: true, strategySeen: true });
        expect([migrated.niqqud, migrated.readAloud, migrated.strategySeen]).toEqual([false, true, true]);
    });

    it('context defaults strategySeen to false and markStrategySeen() persists true', () => {
        const { result } = renderHook(() => usePrepProgress(), { wrapper });
        expect(result.current.strategySeen).toBe(false);
        act(() => result.current.markStrategySeen());
        expect([result.current.strategySeen, loadPrepProgress(KID).strategySeen]).toEqual([true, true]);
    });

    it('context reads a stored strategySeen: true', () => {
        savePrepProgress(KID, { ...emptyPrepProgress(), strategySeen: true });
        const { result } = renderHook(() => usePrepProgress(), { wrapper });
        expect(result.current.strategySeen).toBe(true);
    });
});

describe('first Stage-B mock strategy gate', () => {
    beforeEach(() => localStorage.clear());

    it('fresh profile: cards come before the intro; close marks them seen and opens the intro', () => {
        renderMockB();
        expect(tid('prep-strategy-sheet')).toBeTruthy();
        none('prep-mockb-intro');
        expect(loadPrepProgress(KID).strategySeen).toBeUndefined();

        clicks('prep-strategy-close');
        none('prep-strategy-sheet');
        expect(tid('prep-mockb-intro')).toBeTruthy();
        expect(loadPrepProgress(KID).strategySeen).toBe(true);

        // a later Stage-B mock goes straight to the intro
        cleanup();
        renderMockB();
        none('prep-strategy-sheet');
        expect(tid('prep-mockb-intro')).toBeTruthy();
    });

    it('Escape on the sheet also marks the cards seen', () => {
        renderMockB();
        fireEvent.keyDown(tid('prep-strategy-sheet'), { key: 'Escape' });
        none('prep-strategy-sheet');
        expect(tid('prep-mockb-intro')).toBeTruthy();
        expect(loadPrepProgress(KID).strategySeen).toBe(true);
    });

    it('finishing all 4 cards marks them seen and opens the intro', () => {
        renderMockB();
        clicks('prep-strategy-next', 'prep-strategy-next', 'prep-strategy-next');
        none('prep-mockb-intro');
        expect(loadPrepProgress(KID).strategySeen).toBeUndefined();
        clicks('prep-strategy-done');
        none('prep-strategy-sheet');
        expect(tid('prep-mockb-intro')).toBeTruthy();
        expect(loadPrepProgress(KID).strategySeen).toBe(true);

        cleanup();
        renderMockB();
        none('prep-strategy-sheet');
        expect(tid('prep-mockb-intro')).toBeTruthy();
    });

    it('Stage-A mock never shows the cards, even when strategySeen is false', () => {
        savePrepProgress(KID, { ...emptyPrepProgress(), strategySeen: false });
        render(<MockRoute onAgain={vi.fn()} onExit={vi.fn()} />, { wrapper });
        none('prep-strategy-sheet');
        expect(tid('prep-mock-intro')).toBeTruthy();
        expect(loadPrepProgress(KID).strategySeen).toBe(false);
    });
});

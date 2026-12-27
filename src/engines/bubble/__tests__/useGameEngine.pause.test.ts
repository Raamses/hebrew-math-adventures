// @vitest-environment jsdom
/**
 * Pause support in useGameEngine (W1.5a).
 *
 *   - Pausing cancels the pending rAF so the Blitz clock freezes.
 *   - While paused, nothing is scheduled and timeLeft never changes.
 *   - The first frame after resuming only re-anchors timing refs, so the
 *     paused gap never docks a phantom second; ticking resumes 1s later.
 *   - Unmounting cancels the pending rAF.
 */
import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useGameEngine } from '../useGameEngine';
import type { GameConfig, IGameBehavior } from '../types';

const makeBlitzConfig = (): GameConfig => ({
    modeName: 'Blitz pause test',
    spawnIntervalMs: 800,
    maxOnScreen: 8,
    distractorRatio: 1.5,
    baseVelocity: 0.5,
    winCondition: { type: 'time_limit', value: 60 },
    failCondition: { type: 'timer_zero' },
    difficultyScale: 'linear',
    levelMultiplier: 1.2,
    theme: 'space',
    vfxEnabled: true,
});

const makeBehavior = (): IGameBehavior => ({
    generateNext: () => ({ content: 5, internalValue: 5 }),
    validate: () => true,
    initializeLevel: () => {},
    regenerateProblem: () => {},
});

type PauseProps = { isPaused: boolean };

let pending: Map<number, FrameRequestCallback>;
let nextId: number;
let cancelSpy: Mock<(id: number) => void>;

beforeEach(() => {
    pending = new Map<number, FrameRequestCallback>();
    nextId = 0;
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback): number => {
        nextId += 1;
        pending.set(nextId, cb);
        return nextId;
    });
    cancelSpy = vi.fn<(id: number) => void>((id: number) => {
        pending.delete(id);
    });
    vi.stubGlobal('cancelAnimationFrame', cancelSpy);
});

afterEach(() => {
    vi.unstubAllGlobals();
});

/** Fire every currently pending rAF callback at `time`, flushing React state. */
const fireFrame = (time: number): void => {
    const callbacks = [...pending.values()];
    pending.clear();
    act(() => {
        callbacks.forEach(cb => cb(time));
    });
};

const renderEngine = () => {
    const config = makeBlitzConfig();
    const behavior = makeBehavior();
    return renderHook<ReturnType<typeof useGameEngine>, PauseProps>(
        ({ isPaused }) => useGameEngine(config, behavior, undefined, isPaused),
        { initialProps: { isPaused: false } },
    );
};

/** Run Blitz 60 -> 59 -> 58, then pause. */
const runThenPause = () => {
    const hook = renderEngine();
    expect(hook.result.current.gameState.timeLeft).toBe(60);
    fireFrame(0);
    expect(hook.result.current.gameState.timeLeft).toBe(60);
    fireFrame(1000);
    expect(hook.result.current.gameState.timeLeft).toBe(59);
    fireFrame(2000);
    expect(hook.result.current.gameState.timeLeft).toBe(58);
    expect(pending.size).toBe(1);

    cancelSpy.mockClear();
    hook.rerender({ isPaused: true });
    return hook;
};

describe('useGameEngine pause', () => {
    it('cancels the pending rAF and freezes the Blitz clock when paused', () => {
        const { result } = runThenPause();

        expect(cancelSpy).toHaveBeenCalled();
        expect(pending.size).toBe(0);
        expect(result.current.gameState.timeLeft).toBe(58);
    });

    it('stays frozen while paused and resumes without docking a phantom second', () => {
        const { result, rerender } = runThenPause();

        // Still paused: re-rendering / time passing schedules nothing.
        rerender({ isPaused: true });
        fireFrame(5000);
        expect(pending.size).toBe(0);
        expect(result.current.gameState.timeLeft).toBe(58);

        // Resume: exactly one frame is scheduled.
        rerender({ isPaused: false });
        expect(pending.size).toBe(1);

        // First resumed frame after a 10s gap only re-syncs timing refs.
        fireFrame(12000);
        expect(result.current.gameState.timeLeft).toBe(58);
        expect(pending.size).toBe(1);

        fireFrame(12500);
        expect(result.current.gameState.timeLeft).toBe(58);

        fireFrame(13000);
        expect(result.current.gameState.timeLeft).toBe(57);
    });

    it('cancels the pending rAF on unmount', () => {
        const { unmount } = renderEngine();
        expect(pending.size).toBe(1);

        unmount();

        expect(cancelSpy).toHaveBeenCalledTimes(1);
        expect(pending.size).toBe(0);
    });
});

// @vitest-environment jsdom
/**
 * Pause support in useGameEngine (W1.5a).
 *
 *   - Pausing cancels the pending rAF so the Blitz clock freezes.
 *   - While paused, nothing is scheduled and timeLeft never changes.
 *   - The first frame after resuming only re-anchors timing refs, so the
 *     paused gap never docks a phantom second; ticking resumes 1s later.
 *   - Unmounting cancels the pending rAF.
 *   - handlePop / handleOffScreen are no-ops while paused; <Bubble isPaused>
 *     ignores clicks and off-screen reports until resumed (F1.1).
 */
import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from 'vitest';
import { renderHook, act, render, screen, fireEvent } from '@testing-library/react';
import { createElement } from 'react';
import { useGameEngine } from '../useGameEngine';
import { Bubble } from '../../../components/sensory/Bubble';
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

    it('ignores handlePop and handleOffScreen while paused', () => {
        const { result } = runThenPause();
        const before = result.current.entities;
        expect(before.length).toBeGreaterThan(0);
        const { id } = before[0];
        let popResult = false as ReturnType<typeof result.current.handlePop>;
        act(() => {
            popResult = result.current.handlePop(id);
            result.current.handleOffScreen(id);
        });
        expect(popResult).toBeUndefined();
        expect(result.current.entities).toBe(before);
        expect(result.current.gameState.score).toBe(0);
    });
});

/** Connected observers only: a disconnected observer can never report. */
const activeObservers = new Set<MockIntersectionObserver>();
const LEFT_TOP = { isIntersecting: false, boundingClientRect: { top: -10 } } as unknown as IntersectionObserverEntry;
class MockIntersectionObserver implements IntersectionObserver {
    readonly root = null; readonly rootMargin = '0px'; readonly thresholds: ReadonlyArray<number> = [0];
    readonly cb: IntersectionObserverCallback;
    constructor(cb: IntersectionObserverCallback) { this.cb = cb; }
    observe(): void { activeObservers.add(this); }
    unobserve(): void {}
    disconnect(): void { activeObservers.delete(this); }
    takeRecords(): IntersectionObserverEntry[] { return []; }
}
/** Report the bubble as having left through the top of the viewport. */
const fireAllObservers = (): void => {
    act(() => { [...activeObservers].forEach(o => o.cb([LEFT_TOP], o)); });
};

describe('<Bubble isPaused>', () => {
    beforeEach(() => { activeObservers.clear(); vi.stubGlobal('IntersectionObserver', MockIntersectionObserver); });
    it('blocks clicks, pointer events and off-screen reports until resumed', () => {
        const onClick = vi.fn<(id: string, value: number | string, x: number, y: number) => void>();
        const onOffScreen = vi.fn<(id: string) => void>();
        const props = { id: 'p1', value: 7, x: 10, delay: 0, onClick, onOffScreen };
        const { rerender } = render(createElement(Bubble, { ...props, isPaused: true }));
        const button = screen.getByTestId('bubble-7');
        expect(button.parentElement?.style.pointerEvents).toBe('none');
        fireAllObservers();
        fireEvent.click(button);
        expect(activeObservers.size).toBe(0);
        expect(onOffScreen).not.toHaveBeenCalled();
        expect(onClick).not.toHaveBeenCalled();
        rerender(createElement(Bubble, { ...props, isPaused: false }));
        expect(button.parentElement?.style.pointerEvents).toBe('auto');
        fireAllObservers();
        expect(onOffScreen).toHaveBeenCalledWith('p1');
        fireEvent.click(button);
        expect(onClick).toHaveBeenCalledTimes(1);
    });
});

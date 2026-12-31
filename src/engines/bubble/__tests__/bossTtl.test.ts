// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { RenderHookResult } from '@testing-library/react';
import { resolveEntityTtlMs, useGameEngine } from '../useGameEngine';
import { BUBBLE_ENGINE_CONFIG } from '../../../lib/worldConfig';
import type { BubbleEntity, GameConfig, IGameBehavior } from '../types';

/**
 * FIX(c): Boss TTL tests
 *
 * The boss TTL in useGameEngine.ts was 30s, but boss fall animation takes 32-40s
 * at 0.5x velocity. This caused the boss to vanish mid-screen before the player
 * could defeat it. The fix returns Infinity for boss entities.
 *
 * W2.8c: the decision tree now lives in the exported pure helper `resolveEntityTtlMs`
 * (the same function cleanupSystem calls), so these tests exercise production code
 * instead of a hand-copied replica. A real `useGameEngine` render proves the
 * per-config lifespan overrides actually reach the despawn loop.
 */

describe('resolveEntityTtlMs (FIX(c): boss entities never expire)', () => {
    it('returns Infinity for boss entities', () => {
        expect(resolveEntityTtlMs({ isBoss: true }, false)).toBe(Infinity);
    });

    it('returns Infinity for boss entities even if popped (defensive)', () => {
        expect(resolveEntityTtlMs({ isBoss: true, isPopped: true }, false)).toBe(Infinity);
    });

    it('boss TTL is NOT a finite number less than 45000', () => {
        const ttl = resolveEntityTtlMs({ isBoss: true }, false);
        expect(Number.isFinite(ttl) && ttl < 45000).toBe(false);
    });

    it('returns 30000 for popped non-boss entities', () => {
        expect(resolveEntityTtlMs({ isPopped: true }, false)).toBe(30000);
    });

    it('returns 30000 for power-up entities', () => {
        expect(resolveEntityTtlMs({ isPowerUp: true }, false)).toBe(30000);
    });

    it('returns the default target lifespan (20000) for target entities', () => {
        expect(BUBBLE_ENGINE_CONFIG.TARGET_LIFESPAN_MS).toBe(20000);
        expect(resolveEntityTtlMs({}, true)).toBe(BUBBLE_ENGINE_CONFIG.TARGET_LIFESPAN_MS);
    });

    it('returns the default distractor lifespan (15000) for distractor entities', () => {
        expect(BUBBLE_ENGINE_CONFIG.DISTRACTOR_LIFESPAN_MS).toBe(15000);
        expect(resolveEntityTtlMs({}, false)).toBe(BUBBLE_ENGINE_CONFIG.DISTRACTOR_LIFESPAN_MS);
    });

    it('falls back to defaults when the config has no overrides', () => {
        expect(resolveEntityTtlMs({}, true, {})).toBe(BUBBLE_ENGINE_CONFIG.TARGET_LIFESPAN_MS);
        expect(resolveEntityTtlMs({}, false, {})).toBe(BUBBLE_ENGINE_CONFIG.DISTRACTOR_LIFESPAN_MS);
    });

    it('honours custom config overrides', () => {
        const cfg = { targetLifespanMs: 31000, distractorLifespanMs: 24000 };
        expect(resolveEntityTtlMs({}, true, cfg)).toBe(31000);
        expect(resolveEntityTtlMs({}, false, cfg)).toBe(24000);
    });

    it('config overrides never apply to boss / popped / power-up entities', () => {
        const cfg = { targetLifespanMs: 31000, distractorLifespanMs: 24000 };
        expect(resolveEntityTtlMs({ isBoss: true }, true, cfg)).toBe(Infinity);
        expect(resolveEntityTtlMs({ isPopped: true }, false, cfg)).toBe(30000);
        expect(resolveEntityTtlMs({ isPowerUp: true }, true, cfg)).toBe(30000);
    });

    it('boss TTL Infinity means (now - createdAt) > Infinity is always false', () => {
        const now = Date.now();
        const createdAt = now - 120000; // 2 minutes old
        expect((now - createdAt) > Infinity).toBe(false);
    });
});

describe('useGameEngine despawn honours distractorLifespanMs (real hook)', () => {
    const FRAME_MS = 500; // < STALE_FRAME_THRESHOLD_MS (2000) so spawn credits are never reset
    const T0 = 1_700_000_000_000;

    let frameQueue: Map<number, FrameRequestCallback>;
    let nextFrameId: number;
    let frameTime: number;

    const makeConfig = (overrides: Partial<GameConfig> = {}): GameConfig => ({
        modeName: 'ttl-test',
        spawnIntervalMs: 1_000_000, // no further spawns from credit accrual
        maxOnScreen: 1,             // exactly one bubble at a time
        distractorRatio: 1,
        baseVelocity: 1,
        winCondition: { type: 'endless', value: 0 },
        failCondition: { type: 'strikes', value: 0 },
        difficultyScale: 'linear',
        levelMultiplier: 1,
        theme: 'space',
        vfxEnabled: false,
        ...overrides,
    });

    // Every spawned bubble is a distractor (validate never matches).
    const makeBehavior = (): IGameBehavior => ({
        generateNext: () => ({ content: 7, internalValue: 7, variant: 'medium' }),
        validate: () => false,
        initializeLevel: () => undefined,
        regenerateProblem: () => undefined,
    });

    // Deterministic frame pump: advance the fake clock, then fire the queued rAF callbacks once.
    const step = (dtMs: number): void => {
        vi.advanceTimersByTime(dtMs);
        frameTime += dtMs;
        const callbacks = [...frameQueue.values()];
        frameQueue.clear();
        act(() => {
            for (const cb of callbacks) cb(frameTime);
        });
    };

    const stepFor = (totalMs: number): void => {
        for (let elapsed = 0; elapsed < totalMs; elapsed += FRAME_MS) step(FRAME_MS);
    };

    beforeEach(() => {
        frameQueue = new Map();
        nextFrameId = 1;
        frameTime = 1000; // non-zero: the engine treats 0 as "unseeded"
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(T0);
        vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback): number => {
            const id = nextFrameId++;
            frameQueue.set(id, cb);
            return id;
        });
        vi.stubGlobal('cancelAnimationFrame', (id: number): void => {
            frameQueue.delete(id);
        });
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    const spawnFirstBubble = (cfg: GameConfig): { first: BubbleEntity; result: RenderHookResult<ReturnType<typeof useGameEngine>, unknown> } => {
        const behavior = makeBehavior();
        const result = renderHook(() => useGameEngine(cfg, behavior));
        step(0); // seeds frame timing + initial spawn credits
        step(FRAME_MS);
        expect(result.result.current.entities).toHaveLength(1);
        return { first: result.result.current.entities[0], result };
    };

    it('control: with defaults a distractor despawns once older than 15000ms', () => {
        const { first, result } = spawnFirstBubble(makeConfig());
        const aliveAt = () => result.result.current.entities.some(e => e.id === first.id);

        stepFor(14000);
        expect(aliveAt()).toBe(true);
        stepFor(2000); // ~16s total elapsed > 15000
        expect(aliveAt()).toBe(false);
    });

    it('keeps a distractor alive past 15000ms with distractorLifespanMs=25000, then despawns after 25000ms', () => {
        const { first, result } = spawnFirstBubble(makeConfig({ distractorLifespanMs: 25000 }));
        const aliveAt = () => result.result.current.entities.some(e => e.id === first.id);

        stepFor(16000); // > default 15000, < 25000
        expect(aliveAt()).toBe(true);
        stepFor(8000); // ~24.5s total, still within 25000
        expect(aliveAt()).toBe(true);
        stepFor(2000); // ~26.5s total > 25000
        expect(aliveAt()).toBe(false);
    });
});

// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { render, screen, waitFor } from '@testing-library/react';
import { Bubble } from '../Bubble';

// W1.3 / F1.1: the app root uses <MotionConfig reducedMotion="user">, but the bubble rise
// (y: "110vh" -> "-20vh") is essential gameplay motion (WCAG 2.3.3), so Bubble opts out with
// <MotionConfig reducedMotion="never">. These tests use the REAL framer-motion (no mocks).
// Note: framer-motion queries matchMedia('(prefers-reduced-motion)') without ': reduce'.

const originalMatchMedia = vi.hoisted(() => {
    const prev = window.matchMedia;
    const create = (query: string): MediaQueryList => ({
        matches: query.includes('prefers-reduced-motion'),
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
    });
    Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        writable: true,
        value: create,
    });
    return prev;
});

import { motion, MotionConfig } from 'framer-motion';

const readSource = (relativePath: string): string =>
    readFileSync(path.resolve(process.cwd(), relativePath), 'utf8');

function createMediaQueryList(query: string): MediaQueryList {
    return {
        matches: query.includes('prefers-reduced-motion'),
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
    };
}

class MockIntersectionObserver implements IntersectionObserver {
    readonly root: Element | Document | null = null;
    readonly rootMargin: string = '0px';
    readonly thresholds: ReadonlyArray<number> = [0];
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
    takeRecords(): IntersectionObserverEntry[] {
        return [];
    }
}

describe('Bubble reduced-motion behaviour (W1.3)', () => {
    beforeEach(() => {
        vi.stubGlobal('matchMedia', (query: string) => createMediaQueryList(query));
        vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    afterAll(() => {
        Object.defineProperty(window, 'matchMedia', {
            configurable: true,
            writable: true,
            value: originalMatchMedia,
        });
    });

    it('keeps the bubble rising under OS reduced-motion, unlike a bare motion element (F1.1 regression)', async () => {
        const onOffScreen = vi.fn();

        render(
            <MotionConfig reducedMotion="user">
                <motion.div
                    data-testid="control"
                    initial={{ y: '110vh' }}
                    animate={{ y: '-20vh' }}
                    transition={{ duration: 10 }}
                />
                <Bubble
                    id="b5"
                    value={5}
                    x={10}
                    delay={0}
                    onClick={vi.fn()}
                    onOffScreen={onOffScreen}
                />
            </MotionConfig>
        );

        const control = screen.getByTestId('control');
        const bubble = screen.getByTestId('bubble-5');

        // Premise: under reducedMotion="user" + prefers-reduced-motion, a plain motion element
        // skips its transform animation and jumps straight to the target.
        await waitFor(() => {
            expect(control.getAttribute('style') ?? '').toContain('-20vh');
        });

        // Bubble sits inside the same "user" config but must NOT have skipped to -20vh.
        expect(bubble.getAttribute('style') ?? '').not.toContain('-20vh');
        expect(onOffScreen).not.toHaveBeenCalled();
    });

    it('starts below the viewport on mount (translateY(110vh))', () => {
        render(
            <MotionConfig reducedMotion="user">
                <Bubble
                    id="b5"
                    value={5}
                    x={10}
                    delay={0}
                    onClick={vi.fn()}
                    onOffScreen={vi.fn()}
                />
            </MotionConfig>
        );

        expect(screen.getByTestId('bubble-5').getAttribute('style') ?? '').toContain('110vh');
    });
});

describe('W1.3 CSS fallback and tokens', () => {
    const css = readSource('src/index.css');

    it('defines the unicode-bidi-isolate utility', () => {
        expect(css).toMatch(/@utility unicode-bidi-isolate\s*\{[^}]*unicode-bidi:\s*isolate;/);
    });

    it('defines the --font-rubik theme token', () => {
        expect(css).toContain("--font-rubik: 'Rubik', sans-serif;");
    });

    it('disables CSS animations under prefers-reduced-motion', () => {
        const match = css.match(/@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/);
        expect(match).not.toBeNull();
        const block = match?.[1] ?? '';

        for (const selector of ['.animate-ping', '.animate-pulse', '.animate-bounce', '.animate-in']) {
            expect(block).toContain(selector);
        }
        expect(block).toContain('animation: none !important;');
    });
});

describe('App root motion config', () => {
    it('wraps the app in <MotionConfig reducedMotion="user">', () => {
        expect(readSource('src/App.tsx')).toContain('<MotionConfig reducedMotion="user">');
    });
});

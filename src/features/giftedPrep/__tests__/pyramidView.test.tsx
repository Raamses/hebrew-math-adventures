import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ItemStem } from '../components/ItemStem';
import { pyramidItem } from '../engine/mathReasoning2';
import { scalesItem, triangleItem } from '../engine/mathReasoning4';
import { mistakeDetails } from '../engine/mistakeDetails';
import { stemKey } from '../engine/sections';

describe('number pyramid rendering', () => {
    it('draws the rows as bricks, top row first, inside an LTR block', () => {
        const item = pyramidItem(1222, 3);
        render(<ItemStem stem={item.stem} niqqud />);
        const box = screen.getByTestId('prep-pyramid');
        expect(box.getAttribute('dir')).toBe('ltr');
        // visible text only: the asked brick's sr-only label is not part of what is drawn
        const shown = (b: Element) => (b.querySelector('[aria-hidden="true"]') ?? b).textContent;
        const rows = [...box.children].map(r => [...r.children].map(shown));
        expect(rows).toEqual(item.stem.pyramid!.map(r => [...r]));
        expect(rows.map(r => r.length)).toEqual([1, 2, 3]);
        // the empty bricks are named for screen readers
        expect(screen.getAllByLabelText('ריק')).toHaveLength(2);
    });

    it('the asked brick hides the drawn "?" and reads a visually hidden RTL "סימן שאלה" (same as the series row)', () => {
        const item = pyramidItem(1222, 3);
        render(<ItemStem stem={item.stem} niqqud />);
        const asked = screen.getAllByTestId('prep-pyramid-brick').filter(b => b.querySelector('.sr-only'));
        expect(asked).toHaveLength(1);
        const brick = asked[0];
        expect(brick.hasAttribute('aria-label')).toBe(false);
        expect(brick.className).toContain('border-indigo-500');
        const mark = brick.querySelector('[aria-hidden="true"]');
        expect(mark?.textContent).toBe('?');
        const label = brick.querySelector('.sr-only');
        expect(label?.textContent).toBe('סימן שאלה');
        expect(label?.getAttribute('dir')).toBe('rtl');
        expect(screen.queryByLabelText('סימן שאלה')).toBeNull();
    });

    it('the parent view and the repeat guard read the pyramid, not only the shared question text', () => {
        const a = pyramidItem(1222, 3), b = pyramidItem(1223, 3);
        expect(mistakeDetails(a, null).question).toMatch(/^\d+ \/ ◻ ◻ \/ \d+ \? \d+$/);
        expect(stemKey(a)).not.toBe(stemKey(b));
    });
});

describe('magic triangle rendering', () => {
    it('draws 6 circles in stem order, the asked one marked, inside an LTR block', () => {
        const item = triangleItem(1037, 2);
        render(<ItemStem stem={item.stem} niqqud />);
        const box = screen.getByTestId('prep-triangle');
        expect(box.getAttribute('dir')).toBe('ltr');
        expect(box.className).toContain('unicode-bidi-isolate');
        const cells = screen.getAllByTestId('prep-triangle-cell').map(c => c.textContent);
        expect(cells).toEqual([...item.stem.triangle!]);
        expect(cells.filter(c => c === '?')).toHaveLength(1);
    });

    it('names the asked circle "סימן שאלה" (never a raw "?") and an empty one "ריק", numbers as-is', () => {
        const item = triangleItem(1037, 2);
        render(<ItemStem stem={item.stem} niqqud />);
        const name = screen.getByTestId('prep-triangle').querySelector('svg')!.getAttribute('aria-label')!;
        expect(name.split(', ')).toEqual(item.stem.triangle!.map(c => (c === '?' ? 'סימן שאלה' : c || 'ריק')));
        expect(name).toContain('סימן שאלה');
        expect(name).not.toContain('?');
    });

    it('the parent view reads a filled triangle; an empty one falls back to the question text', () => {
        expect(mistakeDetails(triangleItem(1037, 2), null).question).toMatch(/^▲ (\d+|\?)( (\d+|\?)){5}$/);
        for (let seed = 1; seed <= 200; seed++) {
            const it = triangleItem(seed, 3);
            if (it.stem.triangle!.every(c => c === '')) expect(mistakeDetails(it, null).question).toBe(it.stem.text);
        }
    });
});

describe('multi-line question text (scales ordering)', () => {
    it('keeps one comparison per line: the text has the line breaks and the paragraph preserves them', () => {
        for (const seed of [1000, 1037, 1074]) {
            for (const d of [1, 3] as const) {
                const item = scalesItem(seed, d);
                if (!/הכי (כבד|קל)/.test(item.stem.text!)) continue;
                const { unmount } = render(<ItemStem stem={item.stem} niqqud />);
                const q = screen.getByTestId('prep-question');
                expect(q.className).toContain('whitespace-pre-line');
                // three comparisons, each ending its own line, then the question
                expect(q.textContent!.split('\n')).toHaveLength(4);
                unmount();
            }
        }
    });
});

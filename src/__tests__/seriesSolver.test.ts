import { describe, it, expect } from 'vitest';
import { SeriesFactory } from '../engines/ProblemFactory';
import { solveSeriesSlots } from '../../e2e/seriesSolver';

/**
 * Deterministic coverage for the e2e series solver: slots come from the real SeriesFactory, so the
 * hidden slot (null) can be at any index 0..length-1.
 */
describe('solveSeriesSlots', () => {
    it('recovers the answer for every missingIndex and step (real SeriesFactory)', () => {
        const factory = new SeriesFactory();
        const seen = new Set<number>();
        const steps = [-10, -3, -1, 1, 2, 3, 5, 7, 10];
        for (const step of steps) {
            for (let n = 0; n < 60; n++) {
                const p = factory.generate(3, 'series_simple', { step, length: 4 });
                seen.add(p.missingIndex);
                expect(solveSeriesSlots(p.sequence)).toBe(p.answer);
                expect(solveSeriesSlots(p.sequence, p.missingIndex)).toBe(p.answer);
            }
        }
        expect([...seen].sort()).toEqual([0, 1, 2, 3]);
    });

    it('handles longer sequences from the factory', () => {
        const factory = new SeriesFactory();
        for (let n = 0; n < 100; n++) {
            const p = factory.generate(5, 'series_simple', { length: 6 });
            expect(solveSeriesSlots(p.sequence)).toBe(p.answer);
        }
    });

    it('solves the regression case "? 19 20 21" as 18 (not 22)', () => {
        expect(solveSeriesSlots([null, 19, 20, 21])).toBe(18);
    });

    it('honours a targetIndex override when other slots are non-numeric', () => {
        expect(solveSeriesSlots([10, NaN, 14, null, 18], 3)).toBe(16);
        expect(solveSeriesSlots([10, NaN, 14, null, 18], 1)).toBe(12);
    });

    it('returns null when undeterminable', () => {
        expect(solveSeriesSlots([1, 2, 3, 4])).toBeNull(); // no null / target
        expect(solveSeriesSlots([null, 5])).toBeNull(); // < 2 known
        expect(solveSeriesSlots([null, 5, 6, 9])).toBeNull(); // inconsistent step
        expect(solveSeriesSlots([1, 2, null], 7)).toBeNull(); // out of range
    });
});

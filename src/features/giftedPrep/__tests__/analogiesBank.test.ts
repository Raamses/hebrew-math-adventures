import { describe, it, expect } from 'vitest';
import shippedAnalogies from '../content/he/analogies.json';
import { parseAnalogyBank } from '../engine/bankSchema';
import { ANALOGY_ITEMS } from '../engine/bank';

const shippedA = parseAnalogyBank(shippedAnalogies);

describe('the shipped verbal-analogies bank (promoted round 1)', () => {
    it('ships the round-1 promoted analogies', () => {
        expect(shippedA.length).toBeGreaterThan(0);
        expect(shippedA.map(i => i.id)).toEqual(Array.from({ length: 24 }, (_, n) => 'va-' + String(n + 1).padStart(3, '0')));
        expect(shippedA).toHaveLength(24);
    });

    it('every shipped analogy is reviewed', () => {
        expect(shippedA.length).toBeGreaterThan(0);
        shippedA.forEach(i => expect(i.reviewStatus, i.id).toBe('reviewed'));
    });

    it('the engine bank carries exactly the shipped analogies', () => {
        expect(ANALOGY_ITEMS.map(i => i.id)).toEqual(shippedA.map(i => i.id));
        expect(ANALOGY_ITEMS.length).toBeGreaterThan(0);
    });
});

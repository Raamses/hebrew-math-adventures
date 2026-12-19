import { describe, it, expect } from 'vitest';
// @ts-expect-error -- plain .mjs script without type declarations; exercised as JS
import { promote } from '../../../../scripts/prep-content-promote.mjs';
import draftOddOneOut from '../../../../content-drafts/gifted-prep/he/oddOneOut.json';
import shippedOddOneOut from '../content/he/oddOneOut.json';
import { LANGUAGE_ITEMS, VERBAL_ODD_ONE_OUT_ITEMS } from '../engine/bank';
import { parseVerbalOddOneOutBank } from '../engine/bankSchema';
import { getSectionBuilder, makeBuilders, type SectionBuilder } from '../engine/sections';
import { mulberry32 } from '../engine/prng';
import { hasNiqqud, stripNiqqud } from '../engine/niqqud';
import type { PrepItem } from '../types';

// C4 (ADR vault/decisions/2026-12-gifted-prep-stage-b.md §2, §9): a Stage-B-only verbal kind; 30 drafts, all promoted in C8.
const ODD = 'verbal-odd-one-out';
const drafts = parseVerbalOddOneOutBank(draftOddOneOut);
const byId = new Map(drafts.map(d => [d.id, d]));
const IDS = Array.from({ length: 30 }, (_, n) => `vo-${String(n + 1).padStart(3, '0')}`);

/** `rounds` sessions of `perRound` items from one builder, each on its own seed. */
const drawMany = (build: SectionBuilder, rounds = 30, perRound = 10): PrepItem[] =>
    Array.from({ length: rounds }, (_, r) => build(mulberry32(r + 1), perRound, new Set())).flat();

describe('verbal-odd-one-out bank (C4)', () => {
    it('ships exactly vo-001..vo-030, reviewed, each identical to its draft apart from the review stamps', () => {
        const shipped = parseVerbalOddOneOutBank(shippedOddOneOut);
        expect(shipped).toEqual(VERBAL_ODD_ONE_OUT_ITEMS);
        expect(shipped.map(i => i.id)).toEqual(Array.from({ length: 30 }, (_, n) => 'vo-' + String(n + 1).padStart(3, '0')));
        expect(shipped).toHaveLength(30);
        shipped.forEach(i => expect(i.reviewStatus, i.id).toBe('reviewed'));
        // A stale (e.g. pre-Dicta) promote differs from the current draft and fails here.
        (shippedOddOneOut.items as Record<string, unknown>[]).forEach(i => {
            const { reviewStatus: _s, reviewedBy: _b, reviewedAt: _a, ...rest } = i;
            const { reviewStatus: _d, ...draft } = draftOddOneOut.items.find(d => d.id === i.id)!;
            expect(rest, String(i.id)).toEqual(draft);
        });
    });

    it('has 30 original drafts vo-001..vo-030 of kind and skill verbal-odd-one-out', () => {
        expect(drafts.map(d => d.id)).toEqual(IDS);
        expect(new Set(drafts.map(d => d.id)).size).toBe(30);
        drafts.forEach(d => {
            expect([d.kind, d.skill, d.reviewStatus, d.source], d.id).toEqual([ODD, ODD, 'draft', 'original']);
            expect(new Set(d.options).size, `${d.id} duplicate options`).toBe(4);
        });
    });

    it('every niqqud twin strips back to exactly its plain text (stem, options, explanation)', () => {
        expect(String(draftOddOneOut.niqqudProvenance)).toMatch(/not been human-reviewed/);
        drafts.forEach(d => {
            const pairs: [string, string | undefined][] = [
                [d.stem, d.stemNiqqud], [d.explanation, d.explanationNiqqud], ...d.options.map((o, i): [string, string | undefined] => [o, d.optionsNiqqud?.[i]]),
            ];
            expect(d.optionsNiqqud, `${d.id} option twins`).toHaveLength(4);
            pairs.forEach(([plain, voc]) => {
                expect(voc, `${d.id} missing twin for "${plain}"`).toBeDefined();
                expect(stripNiqqud(voc!), d.id).toBe(plain);
                expect(hasNiqqud(plain), `${d.id} plain text has marks`).toBe(false);
                expect(hasNiqqud(voc!), `${d.id} twin has no marks`).toBe(true);
            });
        });
    });

    it('spreads difficulty 10 / 12 / 8 and balances the key: each answerIndex 0..3 is used 7-8 times', () => {
        const count = <T,>(xs: readonly T[], x: T) => xs.filter(v => v === x).length;
        const diffs = drafts.map(d => d.difficulty);
        expect([1, 2, 3].map(n => count(diffs, n))).toEqual([10, 12, 8]);
        const keys = drafts.map(d => d.answerIndex);
        [0, 1, 2, 3].forEach(k => {
            expect(count(keys, k), `answerIndex ${k}`).toBeGreaterThanOrEqual(7);
            expect(count(keys, k), `answerIndex ${k}`).toBeLessThanOrEqual(8);
        });
    });

    it('no option word repeats across the 30 items, and each explanation names the odd word', () => {
        const words = drafts.flatMap(d => d.options);
        expect(new Set(words).size).toBe(words.length);
        drafts.forEach(d => expect(d.explanation, d.id).toContain(d.options[d.answerIndex]));
    });

    it('rejects an item whose kind is not verbal-odd-one-out, a skill typo, and a valid but foreign skill', () => {
        const item = draftOddOneOut.items[0];
        expect(() => parseVerbalOddOneOutBank({ items: [{ ...item, kind: 'verbal-analogy' }] })).toThrow(/unknown kind/);
        expect(() => parseVerbalOddOneOutBank({ items: [{ ...item, kind: 'word-meaning' }] })).toThrow(/unknown kind/);
        expect(() => parseVerbalOddOneOutBank({ items: [{ ...item, skill: 'odd-one-out-verbal' }] })).toThrow(/unknown skill/);
        expect(() => parseVerbalOddOneOutBank({ items: [{ ...item, skill: 'verbal-analogy' }] })).toThrow(/skill must be verbal-odd-one-out/);
    });
});

describe('verbal-odd-one-out is Stage-B verbal only (ADR stage-b §2)', () => {
    it('an odd-one-out-only pool lights up verbal and leaves the Stage-A language section absent', () => {
        const builders = makeBuilders([], [], [], drafts);
        expect(builders.language).toBeUndefined();
        const items = builders.verbal!(mulberry32(1), 8, new Set());
        expect(items).toHaveLength(8);
        items.forEach(it => {
            expect([it.kind, it.section, it.skill], it.id).toEqual([ODD, 'verbal', ODD]);
            const src = byId.get(it.id)!;
            expect(it.options[it.answerIndex], it.id).toBe(src.options[src.answerIndex]);
            expect(it.optionsNiqqud![it.answerIndex], it.id).toBe(src.optionsNiqqud![src.answerIndex]);
        });
    });

    it('with the real language bank, verbal draws odd-one-out items and language never does (100+ draws)', () => {
        expect(LANGUAGE_ITEMS.length).toBeGreaterThan(0);
        const builders = makeBuilders([], LANGUAGE_ITEMS, [], drafts);
        const verbal = drawMany(builders.verbal!);
        const language = drawMany(builders.language!);
        expect(verbal.length).toBeGreaterThanOrEqual(100);
        expect(language.length).toBeGreaterThanOrEqual(100);
        expect(verbal.some(it => it.kind === ODD)).toBe(true);
        expect(verbal.some(it => it.kind !== ODD)).toBe(true);
        verbal.forEach(it => expect(it.section, it.id).toBe('verbal'));
        expect(language.filter(it => it.kind === ODD || it.skill === ODD).map(it => it.id)).toEqual([]);
        language.forEach(it => expect(it.section, it.id).toBe('language'));
    });

    it('the real app BUILDERS serve the shipped odd-one-out bank in verbal only (engine/sections.ts wiring)', () => {
        const verbal = drawMany(getSectionBuilder('verbal')!);
        const language = drawMany(getSectionBuilder('language')!);
        expect(verbal.length).toBeGreaterThanOrEqual(100);
        expect(language.length).toBeGreaterThanOrEqual(100);
        const odd = verbal.filter(it => it.kind === ODD);
        expect(odd.length).toBeGreaterThan(0);
        odd.forEach(it => expect([it.section, it.skill], it.id).toEqual(['verbal', ODD]));
        expect(language.filter(it => it.kind === ODD || it.skill === ODD).map(it => it.id)).toEqual([]);
        language.forEach(it => expect(it.section, it.id).toBe('language'));
    });
});

describe('prep-content-promote for the verbal-odd-one-out drafts', () => {
    const base = { reading: { passages: [] }, language: { items: [] }, oddOneOut: draftOddOneOut };
    const decisions = {
        'vo-001': { status: 'approve' }, 'vo-002': { status: 'edit', note: 'fix' }, 'vo-003': { status: 'drop' },
        'vo-005': { status: 'approve' },
    };
    const first = promote(base, decisions, { reviewer: 'Ram', today: '2099-01-01' }).oddOneOut;

    it('ships only approved items, stamped, text unchanged, with the bank niqqud provenance', () => {
        expect(first.items.map((i: { id: string }) => i.id)).toEqual(['vo-001', 'vo-005']);
        first.items.forEach((i: Record<string, unknown>) => {
            const { reviewStatus, reviewedBy, reviewedAt, ...rest } = i;
            const { reviewStatus: _d, ...draft } = draftOddOneOut.items.find(d => d.id === i.id)!;
            expect(rest, String(i.id)).toEqual(draft);
            expect([reviewStatus, reviewedBy, reviewedAt]).toEqual(['reviewed', 'Ram', '2099-01-01']);
        });
        expect(first.niqqudProvenance).toBe(draftOddOneOut.niqqudProvenance);
        parseVerbalOddOneOutBank(first).forEach(i => expect(i.reviewStatus, i.id).toBe('reviewed'));
    });

    it('edit, drop and undecided items never ship', () => {
        expect(promote(base, {}, { today: '2099-01-01' }).oddOneOut.items).toEqual([]);
        const shipped = new Set(first.items.map((i: { id: string }) => i.id));
        ['vo-002', 'vo-003', 'vo-004'].forEach(id => expect(shipped.has(id), id).toBe(false));
    });

    it('carries reviewedAt / reviewedBy over by id; newly approved items get today and the reviewer', () => {
        const shipped = { oddOneOut: { items: [{ id: 'vo-001', reviewedAt: '2026-12-20', reviewedBy: 'Ram' }] } };
        const again = promote(base, decisions, { reviewer: 'Other', today: '2100-01-01', shipped }).oddOneOut;
        expect(again.items.map((i: { reviewedBy: string; reviewedAt: string }) => [i.reviewedBy, i.reviewedAt]))
            .toEqual([['Ram', '2026-12-20'], ['Other', '2100-01-01']]);
        expect(promote(base, decisions, { reviewer: 'X', today: '2100-01-01', shipped: { oddOneOut: first } }).oddOneOut).toEqual(first);
    });

    it('callers that pass no oddOneOut bank still promote, to an empty odd-one-out bank', () => {
        const out = promote({ reading: { passages: [] }, language: { items: [] } }, { 'vo-001': { status: 'approve' } }, { today: '2099-01-01' });
        expect(out.oddOneOut).toEqual({ schemaVersion: 1, items: [] });
        expect(out.analogies).toEqual({ schemaVersion: 1, items: [] });
    });
});

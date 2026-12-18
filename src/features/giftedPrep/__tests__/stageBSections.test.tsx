import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PrepHub } from '../components/PrepHub';
import { PrepProgressProvider } from '../context/PrepProgressContext';
import { ANALOGY_ITEMS, LANGUAGE_ITEMS, READING_PASSAGES, languageItems } from '../engine/bank';
import { buildMock } from '../engine/mock';
import { buildFigural, buildMath, buildQuant, FIGURAL_SLOTS, getSectionBuilder, makeBuilders, SECTION_EMOJI, SECTION_ORDER, STAGE_B_ORDER } from '../engine/sections';
import { mulberry32 } from '../engine/prng';
import { SKILL_TAGS } from '../types';
import { LEARN_COUNT } from '../components/LearnRoute';

const noSeen = new Set<string>();

describe('Stage-B section constants', () => {
    it('STAGE_B_ORDER is verbal, quant, figural; Stage-A SECTION_ORDER is unchanged', () => {
        expect(STAGE_B_ORDER).toEqual(['verbal', 'quant', 'figural']);
        expect(SECTION_ORDER).toEqual(['reading', 'language', 'math']);
    });
    it('has emoji for every section and the figure-* skill tags', () => {
        expect(SECTION_EMOJI.verbal).toBe('🗣️');
        expect(SECTION_EMOJI.quant).toBe('🧮');
        expect(SECTION_EMOJI.figural).toBe('🔷');
        for (const tag of ['figure-series', 'figure-matrix', 'figure-odd', 'figure-analogy']) expect(SKILL_TAGS).toContain(tag);
    });
});

describe('buildQuant', () => {
    const items = Array.from({ length: 6 }, (_, s) => buildQuant(mulberry32(s + 1), 10, noSeen)).flat();
    it('gives section quant and zero shape puzzles over >= 30 items', () => {
        expect(items.length).toBeGreaterThanOrEqual(30);
        for (const it of items) {
            expect(it.section).toBe('quant');
            expect(it.optionFigures).toBeUndefined();
            expect(it.stem.figures).toBeUndefined();
        }
    });
    it('covers series, arithmetic, word problems, number pictures and reasoning', () => {
        const kinds = new Set<string>(items.map(i => i.kind));
        for (const k of ['math-sequence', 'math-exercise', 'math-missing', 'math-word', 'math-picture']) {
            expect(kinds.has(k), k).toBe(true);
        }
        const reasoning = ['math-backwards', 'math-sum-difference', 'math-position', 'math-counting', 'math-parity', 'math-pyramid',
            'math-calendar', 'math-machine', 'math-hidden-digit', 'math-clues', 'math-scales', 'math-triangle', 'math-logic', 'math-equalize', 'math-legs'];
        expect(items.some(i => reasoning.includes(i.kind))).toBe(true);
    });
    it('follows the 10-slot mix: 2 series, 2 word, 1 number picture per 10 items', () => {
        const ten = buildQuant(mulberry32(7), 10, noSeen);
        // slots 0 and 5 are always sequence; slot 4 (number-sense) excludes 'number-pattern'
        // (F2.2: the series slots already cover it, ADR §2), so the series count stays 2.
        expect(ten.filter(i => i.kind === 'math-sequence')).toHaveLength(2);
        expect(ten.filter(i => i.kind === 'math-picture')).toHaveLength(1);
        expect(ten.filter(i => i.kind === 'math-word')).toHaveLength(2);
    });
});

describe('makeBuilders', () => {
    it('registers verbal drawing from the shared ADR §2 pool, and quant', () => {
        const b = makeBuilders(READING_PASSAGES, LANGUAGE_ITEMS, ANALOGY_ITEMS);
        expect(b.quant).toBe(buildQuant);
        const verbal = b.verbal!(mulberry32(3), 6, noSeen);
        expect(verbal.length).toBeGreaterThan(0);
        verbal.forEach(i => expect(i.section).toBe('verbal'));
        // Every drawn id comes from the shared pool (Stage-A language items + the analogy bank).
        const bankIds = new Set([...LANGUAGE_ITEMS, ...ANALOGY_ITEMS].map(i => i.id));
        verbal.forEach(i => expect(bankIds.has(i.id)).toBe(true));
        expect(b.figural).toBe(buildFigural);
    });
    it('omits verbal when language and analogy pools are empty, still has the procedural quant and figural', () => {
        const b = makeBuilders([], [], []);
        expect(b.verbal).toBeUndefined();
        expect(b.language).toBeUndefined();
        expect(b.quant).toBeDefined();
        expect(b.figural).toBe(buildFigural);
    });
    it('serves the analogy bank in both sections, tagged with the section drawn for', () => {
        // F3.1: ADR §2 "Pooling (shared, not moved)" — ANALOGY_ITEMS feed BOTH sections, and each
        // PrepItem records the section it was drawn for. Pinned with a full pool draw so it fails
        // the day verbal stops serving the va-* bank (or the section tag disappears).
        const b = makeBuilders(READING_PASSAGES, LANGUAGE_ITEMS, ANALOGY_ITEMS);
        const pool = LANGUAGE_ITEMS.length + ANALOGY_ITEMS.length;
        const language = b.language!(mulberry32(21), pool, noSeen);
        const verbal = b.verbal!(mulberry32(22), pool, noSeen);
        const vaIds = new Set(ANALOGY_ITEMS.map(i => i.id));
        const langVa = language.filter(i => vaIds.has(i.id));
        const verVa = verbal.filter(i => vaIds.has(i.id));
        expect(langVa.length, 'language still serves the analogy pool').toBeGreaterThan(0);
        expect(verVa.length, 'verbal draws the analogy part of the shared pool').toBeGreaterThan(0);
        langVa.forEach(i => expect(i.section).toBe('language'));
        verVa.forEach(i => expect(i.section).toBe('verbal'));
        // the same ids are served in both sections; only the recorded section differs
        expect(new Set(langVa.map(i => i.id)).symmetricDifference(new Set(verVa.map(i => i.id))).size).toBe(0);
    });
});

describe('buildQuant builder mix pin at LEARN_COUNT (F1.4; mock + adaptive candidate pool)', () => {
    // B8: learn sessions route through buildAdaptiveB; this pins the builder's own mix (mock + candidate pool).
    it('keeps the 10-slot family mix over LEARN_COUNT items', () => {
        // Slot 4 (number-sense) is item-seed dependent: pickBy(list, seed) =
        // NUMBER_SENSE_MAKERS[NUMBER_SENSE_TAGS_WITHOUT_NUMBER_PATTERN[seed % 5]]; for seed 7 that is
        // 'odd-one-out' -> math-odd-one-out (F2.2: the reviewed mix, no series from the number-sense slot).
        // Verified seed-7 LEARN_COUNT=12 layout:
        // 0 sequence, 1 exercise, 2 word, 3 picture, 4 odd-one-out, 5 sequence,
        // 6 missing (math-missing), 7 word (story), 8 parity, 9 pyramid (B4: a v2 series shows up to 8 numbers,
        // so the last-3 repetition guard redraws reasoning more often and seed 7 now lands on parity/pyramid),
        // 10 = slot 0 again (sequence), 11 = slot 1 again (exercise).
        const twelve = buildQuant(mulberry32(7), LEARN_COUNT, noSeen);
        expect(twelve).toHaveLength(LEARN_COUNT);
        expect(twelve.map(i => i.kind)).toEqual([
            'math-sequence', 'math-exercise', 'math-word', 'math-picture', 'math-odd-one-out', 'math-sequence',
            'math-missing', 'math-word', 'math-parity', 'math-pyramid', 'math-sequence', 'math-exercise',
        ]);
        // math-sequence: slots 0 and 5, plus slot 0 again on wrap = 3
        expect(twelve.filter(i => i.kind === 'math-sequence')).toHaveLength(3);
        // arithmetic family: slot 1 (exercise) twice + slot 6 (missing or balance, both kind math-missing)
        expect(twelve.filter(i => i.kind === 'math-exercise' || i.kind === 'math-missing')).toHaveLength(3);
        expect(twelve.filter(i => i.kind === 'math-word')).toHaveLength(2);
        expect(twelve.filter(i => i.kind === 'math-picture')).toHaveLength(1);
        const numberSenseKinds = ['math-sequence', 'math-compare', 'math-missing', 'math-odd-one-out', 'math-place-value', 'math-double-half', 'math-money'];
        expect(numberSenseKinds).toContain(twelve[4].kind);
        const reasoningKinds = ['math-backwards', 'math-sum-difference', 'math-position', 'math-counting', 'math-parity', 'math-pyramid',
            'math-calendar', 'math-machine', 'math-hidden-digit', 'math-clues', 'math-scales', 'math-triangle', 'math-logic', 'math-equalize', 'math-legs'];
        expect(reasoningKinds).toContain(twelve[8].kind);
        expect(reasoningKinds).toContain(twelve[9].kind);
    });
});

describe('buildFigural (B2 + B3)', () => {
    const SKILL_OF_LAYOUT: Readonly<Record<string, string>> = {
        row: 'figure-series', grid: 'figure-matrix', analogy: 'figure-analogy', none: 'figure-odd',
    };
    it('fills 8 slots with 3 v2 series + 3 v2 matrices + 1 odd + 1 analogy, all section figural with figure-* skills', () => {
        expect(FIGURAL_SLOTS).toEqual(['series', 'matrix', 'odd', 'series', 'matrix', 'analogy', 'series', 'matrix']);
        for (let s = 1; s <= 6; s++) {
            const eight = buildFigural(mulberry32(s), 8, noSeen);
            expect(eight.map(i => i.skill)).toEqual(FIGURAL_SLOTS.map(f => `figure-${f}`));
            for (const it of eight) {
                expect(it.section).toBe('figural');
                expect(it.kind).toBe('math-picture');
                expect(it.id.startsWith(`figural-${it.skill.slice('figure-'.length)}:`)).toBe(true);
                expect(it.optionFigures).toHaveLength(4);
                // the skill matches what is drawn: a series row, a 3×3 grid, an A:B::C:? row, or no board (odd one out)
                expect(SKILL_OF_LAYOUT[it.stem.figures?.layout ?? 'none']).toBe(it.skill);
            }
            expect(eight.filter(i => i.skill === 'figure-series')).toHaveLength(3);
            expect(eight.filter(i => i.skill === 'figure-matrix')).toHaveLength(3);
            expect(eight.filter(i => i.skill === 'figure-odd')).toHaveLength(1);
            expect(eight.filter(i => i.skill === 'figure-analogy')).toHaveLength(1);
        }
    });
    it('steps difficulty up through the session and never repeats an item', () => {
        const items = buildFigural(mulberry32(9), LEARN_COUNT, noSeen);
        expect(items).toHaveLength(LEARN_COUNT);
        expect(items[0].difficulty).toBe(1);
        expect(items[LEARN_COUNT - 1].difficulty).toBe(3);
        expect(new Set(items.map(i => i.id)).size).toBe(LEARN_COUNT);
    });
});

describe('Stage A unchanged', () => {
    it('language pool still draws section language', () => {
        languageItems(mulberry32(2), 5, noSeen).forEach(i => expect(i.section).toBe('language'));
    });
    it('buildMath still includes shape puzzles', () => {
        const all = Array.from({ length: 10 }, (_, s) => buildMath(mulberry32(s + 1), 31, noSeen)).flat();
        expect(all.some(i => i.optionFigures !== undefined)).toBe(true);
        all.forEach(i => expect(i.section).toBe('math'));
    });
    it('buildMock keeps reading/math only', () => {
        const sections = buildMock(mulberry32(1), noSeen).map(p => p.section);
        sections.forEach(s => expect(['reading', 'math']).toContain(s));
    });
});

describe('PrepHub Stage-B track', () => {
    it('shows verbal, quant and figural tiles, keeps Stage-A tiles and mock working', () => {
        const onLearn = vi.fn();
        const onMock = vi.fn();
        render(<PrepProgressProvider profileId="kid"><PrepHub onBack={vi.fn()} onLearn={onLearn} onMock={onMock} /></PrepProgressProvider>);
        expect(getSectionBuilder('figural')).toBe(buildFigural);
        expect(screen.getByTestId('prep-learn-verbal')).toBeTruthy();
        expect(screen.getByTestId('prep-learn-quant')).toBeTruthy();
        expect(screen.getByTestId('prep-learn-figural')).toBeTruthy();
        fireEvent.click(screen.getByTestId('prep-learn-figural'));
        expect(onLearn).toHaveBeenCalledWith('figural');
        expect(screen.getByTestId('prep-stage-b')).toBeTruthy();
        fireEvent.click(screen.getByTestId('prep-learn-quant'));
        expect(onLearn).toHaveBeenCalledWith('quant');
        fireEvent.click(screen.getByTestId('prep-learn-math'));
        expect(onLearn).toHaveBeenCalledWith('math');
        fireEvent.click(screen.getByTestId('prep-mock'));
        expect(onMock).toHaveBeenCalled();
    });
});

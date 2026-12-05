import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PrepHub } from '../components/PrepHub';
import { PrepProgressProvider } from '../context/PrepProgressContext';
import { ANALOGY_ITEMS, LANGUAGE_ITEMS, READING_PASSAGES, languageItems } from '../engine/bank';
import { buildMock } from '../engine/mock';
import { buildMath, buildQuant, getSectionBuilder, makeBuilders, SECTION_EMOJI, SECTION_ORDER, STAGE_B_ORDER } from '../engine/sections';
import { mulberry32 } from '../engine/prng';
import { SKILL_TAGS } from '../types';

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
        expect(ten.filter(i => i.kind === 'math-sequence')).toHaveLength(2);
        expect(ten.filter(i => i.kind === 'math-picture')).toHaveLength(1);
        expect(ten.filter(i => i.kind === 'math-word')).toHaveLength(2);
    });
});

describe('makeBuilders', () => {
    it('registers verbal drawing from the combined pool with section verbal, and quant', () => {
        const b = makeBuilders(READING_PASSAGES, LANGUAGE_ITEMS, ANALOGY_ITEMS);
        expect(b.quant).toBe(buildQuant);
        const verbal = b.verbal!(mulberry32(3), 6, noSeen);
        expect(verbal.length).toBeGreaterThan(0);
        verbal.forEach(i => expect(i.section).toBe('verbal'));
        expect(b.figural).toBeUndefined();
    });
    it('omits verbal when language and analogy pools are empty, still has quant, never figural', () => {
        const b = makeBuilders([], [], []);
        expect(b.verbal).toBeUndefined();
        expect(b.language).toBeUndefined();
        expect(b.quant).toBeDefined();
        expect(b.figural).toBeUndefined();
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
    it('shows verbal and quant tiles, hides figural, keeps Stage-A tiles and mock working', () => {
        const onLearn = vi.fn();
        const onMock = vi.fn();
        render(<PrepProgressProvider profileId="kid"><PrepHub onBack={vi.fn()} onLearn={onLearn} onMock={onMock} /></PrepProgressProvider>);
        expect(getSectionBuilder('figural')).toBeUndefined();
        expect(screen.getByTestId('prep-learn-verbal')).toBeTruthy();
        expect(screen.getByTestId('prep-learn-quant')).toBeTruthy();
        expect(screen.queryByTestId('prep-learn-figural')).toBeNull();
        expect(screen.getByTestId('prep-stage-b')).toBeTruthy();
        fireEvent.click(screen.getByTestId('prep-learn-quant'));
        expect(onLearn).toHaveBeenCalledWith('quant');
        fireEvent.click(screen.getByTestId('prep-learn-math'));
        expect(onLearn).toHaveBeenCalledWith('math');
        fireEvent.click(screen.getByTestId('prep-mock'));
        expect(onMock).toHaveBeenCalled();
    });
});

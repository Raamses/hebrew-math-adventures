// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { useProfile } from '../../context/ProfileContext';
import type { ArithmeticProblem, SeriesProblem } from '../../lib/gameLogic';

const holder = vi.hoisted(() => ({
    age: null as number | null,
    throws: false,
}));

vi.mock('../../context/ProfileContext', () => ({
    useProfile: (): ReturnType<typeof useProfile> => {
        if (holder.throws) throw new Error('useProfile must be used within a ProfileProvider');
        const profile = holder.age === null ? null : { age: holder.age };
        return { profile, updateProfile: vi.fn(), recordSession: vi.fn() } as unknown as ReturnType<typeof useProfile>;
    },
}));

import { NumberInput } from '../math-card/NumberInput';
import { ArithmeticView } from '../math-card/ArithmeticView';
import { SeriesView } from '../math-card/SeriesView';
import { isYoungLearner } from '../../lib/progression';

const setProfile = (age: number | null, throws = false): void => {
    holder.age = age;
    holder.throws = throws;
};
const arithmetic: ArithmeticProblem = { type: 'arithmetic', id: 'a1', answer: 5, num1: 2, num2: 3, operator: '+', missing: 'answer' };
const series: SeriesProblem = { type: 'series', id: 's1', answer: 8, sequence: [2, 4, 6, null], missingIndex: 3, rule: '+2' };
const renderInput = (largeTouch?: boolean): HTMLElement => {
    render(<NumberInput value="" onChange={vi.fn()} largeTouch={largeTouch} />);
    return screen.getByTestId('math-input');
};
const renderSeries = (): HTMLElement => {
    render(<SeriesView problem={series} answer="" setAnswer={vi.fn()} />);
    return screen.getByTestId('math-input');
};

describe('W2.8b isYoungLearner', () => {
    it('ages 5/6 are young; 7, 8, null, undefined are not', () => {
        for (const age of [5, 6]) expect(isYoungLearner({ age })).toBe(true);
        for (const p of [{ age: 7 }, { age: 8 }, null, undefined]) expect(isYoungLearner(p)).toBe(false);
    });
});

describe('W2.8b NumberInput large touch', () => {
    it.each([5, 6])('age %i gets the large touch input', (age) => {
        setProfile(age);
        const input = renderInput();
        expect(input).toHaveAttribute('data-large-touch', 'true');
        for (const cls of ['w-24', 'sm:w-28', 'text-4xl', 'sm:text-6xl']) expect(input.className).toContain(cls);
        expect(input.className).not.toContain('text-3xl');
    });

    it.each<[string, number | null]>([['age 7', 7], ['no profile', null]])('%s keeps the standard size', (_label, age) => {
        setProfile(age);
        const input = renderInput();
        expect(input).not.toHaveAttribute('data-large-touch');
        expect(input.className).toContain('w-16');
    });

    it.each<[number, boolean]>([[8, true], [5, false]])('explicit largeTouch overrides age %i', (age, forced) => {
        setProfile(age);
        const input = renderInput(forced);
        if (forced) expect(input).toHaveAttribute('data-large-touch', 'true');
        else expect(input).not.toHaveAttribute('data-large-touch');
    });

    it('falls back to standard size without ProfileProvider', () => {
        setProfile(5, true);
        expect(renderInput()).not.toHaveAttribute('data-large-touch');
    });
});

describe('W2.8b ArithmeticView / SeriesView', () => {
    it('ArithmeticView: age 5 input digits are larger than the equation text', () => {
        setProfile(5);
        render(<ArithmeticView problem={arithmetic} answer="" setAnswer={vi.fn()} wrongAttempts={0} />);
        const input = screen.getByTestId('math-input');
        for (const cls of ['text-4xl', 'sm:text-6xl']) expect(input.className).toContain(cls);
    });

    it('SeriesView: age 5 uses larger digits on both input and static slots and a wider wrapper', () => {
        setProfile(5);
        const input = renderSeries();
        for (const cls of ['text-2xl', 'sm:text-5xl']) expect(input.className).toContain(cls);
        for (const cls of ['text-lg', 'sm:text-4xl']) expect(input.className).not.toContain(cls);
        expect(input.parentElement?.className).toContain('max-w-[7.5rem]');
        for (const label of ['2', '4', '6']) {
            const slot = screen.getByText(label);
            for (const cls of ['text-2xl', 'sm:text-5xl']) expect(slot.className).toContain(cls);
            for (const cls of ['text-lg', 'sm:text-4xl']) expect(slot.className).not.toContain(cls);
        }
    });

    it('SeriesView: age 8 keeps standard sizing on both input and static slots', () => {
        setProfile(8);
        const input = renderSeries();
        for (const cls of ['text-lg', 'sm:text-4xl']) expect(input.className).toContain(cls);
        expect(input.parentElement?.className).toContain('max-w-[6rem]');
        for (const label of ['2', '4', '6']) {
            const slot = screen.getByText(label);
            for (const cls of ['text-lg', 'sm:text-4xl']) expect(slot.className).toContain(cls);
        }
    });
});

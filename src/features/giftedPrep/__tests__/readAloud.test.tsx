import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { PrepProgressProvider, usePrepProgress } from '../context/PrepProgressContext';
import { emptyPrepProgress, loadPrepProgress, migratePrepProgress, savePrepProgress } from '../engine/storage';
import { ReadAloudButton, buildReadAloudText } from '../components/ReadAloudButton';
import { exerciseItem, missingItem } from '../engine/arithmetic';
import { numberPictureItem } from '../engine/pictures';
import { compareItem } from '../engine/mathCompare';
import { pyramidItem } from '../engine/mathReasoning2';
import { triangleItem } from '../engine/mathReasoning4';
import { pickOptions } from '../engine/niqqud';
import { ANALOGY_ITEMS, READING_PASSAGES } from '../engine/bank';
import type { PrepItem } from '../types';

const wrapper = ({ children }: { children: ReactNode }) => <PrepProgressProvider profileId="kid">{children}</PrepProgressProvider>;

const spoken = (i: PrepItem) => buildReadAloudText(i.stem, i.options, false);
const item = exerciseItem(7, 2);
const stem = item.stem;
const options = pickOptions(false, item.options);
const [opA, opB] = (stem.equation ?? '').split(/\s[+-]\s/).map(s => s.replace(/\s*=.*$/, '').trim());

interface FakeUtterance { text: string; lang: string; voice: unknown }
type Listener = () => void;
function installSpeech(initial: { lang: string; name: string }[]) {
    let voices = initial;
    const listeners = new Set<Listener>();
    const synth = {
        speak: vi.fn(),
        cancel: vi.fn(),
        getVoices: () => voices,
        addEventListener: (_: string, l: Listener) => listeners.add(l),
        removeEventListener: (_: string, l: Listener) => listeners.delete(l),
    };
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true, writable: true });
    class Utterance implements FakeUtterance { text: string; lang = ''; voice: unknown = null; constructor(text: string) { this.text = text; } }
    vi.stubGlobal('SpeechSynthesisUtterance', Utterance);
    return {
        synth,
        setVoices(v: { lang: string; name: string }[]) { voices = v; listeners.forEach(l => l()); },
    };
}

const HE = { lang: 'he-IL', name: 'Carmit' };
const EN = { lang: 'en-US', name: 'Zira' };
const seedReadAloud = (on: boolean) => savePrepProgress('kid', { ...emptyPrepProgress(), readAloud: on });
const view = () => render(<ReadAloudButton stem={stem} options={options} niqqud={false} />, { wrapper });

describe('readAloud persistence', () => {
    beforeEach(() => localStorage.clear());

    it('save -> load round-trips true, false and absent (undefined)', () => {
        [true, false].forEach(on => { savePrepProgress('kid', { ...emptyPrepProgress(), readAloud: on }); expect(loadPrepProgress('kid').readAloud).toBe(on); });
        savePrepProgress('kid', emptyPrepProgress());
        expect(loadPrepProgress('kid').readAloud).toBeUndefined();
        expect(migratePrepProgress({ ...emptyPrepProgress(), readAloud: 'yes' }).readAloud).toBeUndefined();
    });

    it('context defaults readAloud to false and setReadAloud(true) persists', () => {
        const { result } = renderHook(() => usePrepProgress(), { wrapper });
        expect(result.current.readAloud).toBe(false);
        act(() => result.current.setReadAloud(true));
        expect([result.current.readAloud, loadPrepProgress('kid').readAloud]).toEqual([true, true]);
    });
});

describe('buildReadAloudText', () => {
    it('exercise item: stem, spoken equation with its operands, then lettered options', () => {
        const plain = buildReadAloudText(stem, options, false);
        for (const s of [stem.text, opA, opB, 'שווה כמה']) expect(plain).toContain(s);
        expect(plain).toMatch(/ועוד|פחות/);
        expect(plain).not.toMatch(/[+=]/);
        options.forEach((o, i) => expect(plain).toContain(`${'אבגד'[i]}. ${o}`));
        expect(plain.indexOf('א.')).toBeGreaterThan(plain.indexOf(opB));
    });

    it('niqqud twin only when on', () => {
        expect(buildReadAloudText(stem, options, false)).not.toContain(stem.textNiqqud);
        expect(buildReadAloudText(stem, options, true)).toContain(stem.textNiqqud);
        expect(buildReadAloudText({}, ['x'], true)).toContain('א. x');
    });

    it('missing-number item: hidden operand is read as "כמה"', () => {
        const m = missingItem(7, 2);
        const text = spoken(m);
        for (const s of ['כמה', 'שווה']) expect(text).toContain(s);
        m.options.forEach(o => expect(text).toContain(o));
    });

    it('number-picture item: icons spoken as Hebrew nouns, operators spoken', () => {
        const p = numberPictureItem(7, 2); const text = spoken(p);
        expect(text.match(/תפוח|בננה|כוכב|דג|בלון|תות|כדור|פרח/g)?.length ?? 0).toBeGreaterThanOrEqual(3);
        for (const l of p.stem.pictureLines ?? []) expect(text).toContain(`שווה ${l.split('=')[1].trim()}`);
        expect(text).not.toMatch(/🍎|🍌|⭐|🐟|🎈|🍓|⚽|🌸/u);
    });

    it('options with operators are spoken (compare item); "?" options stay intact', () => {
        const text = spoken(compareItem(7, 2));
        expect(text).toMatch(/ועוד|פחות/); expect(text).not.toMatch(/[+\-−]/);
        const q = READING_PASSAGES.flatMap(p => p.questions).find(x => x.options.some(o => o.includes('?')))!, oq = q.options.find(o => o.includes('?'))!;
        expect(buildReadAloudText({ text: q.stem }, q.options, false)).toContain(oq);
    });

    it('analogy "::" stem speaks symbols; ordinary "?" stems are left alone', () => {
        const a = buildReadAloudText({ text: ANALOGY_ITEMS[0].stem }, ANALOGY_ITEMS[0].options, false);
        for (const w of ['לעומת', 'כמו']) expect(a).toContain(w);
        expect(a.split('\n')[0]).toMatch(/כמה$/);
        expect(buildReadAloudText({ text: 'שאלה?' }, ['x'], false)).toBe('שאלה?\nא. x');
    });

    it('pyramid and triangle items read their bricks/cells', () => {
        const py = pyramidItem(7, 2);
        const pyText = spoken(py);
        expect(pyText).toContain('כמה');
        for (const n of (py.stem.pyramid ?? []).flat().filter(c => /^\d+$/.test(c))) expect(pyText).toContain(n);
        const trText = spoken(triangleItem(7, 2));
        expect((trText.match(/ריק|כמה|\d+/g) ?? []).length).toBeGreaterThanOrEqual(6);
    });

    it('passage title and text come before the question (niqqud twin when on)', () => {
        const passage = { id: 'p', title: 'כותרת', text: 'טקסט הקטע', titleNiqqud: 'כּוֹתֶרֶת', textNiqqud: 'טֶקְסְט' };
        const s = { text: 'שאלה?', passage }, plain = buildReadAloudText(s, ['x'], false);
        expect(plain.indexOf('כותרת')).toBeLessThan(plain.indexOf('טקסט הקטע'));
        expect(plain.indexOf('טקסט הקטע')).toBeLessThan(plain.indexOf('שאלה?'));
        expect(buildReadAloudText(s, ['x'], true)).toContain('כּוֹתֶרֶת');
    });
});

describe('ReadAloudButton', () => {
    beforeEach(() => localStorage.clear());
    afterEach(() => {
        vi.unstubAllGlobals();
        Reflect.deleteProperty(window, 'speechSynthesis');
    });

    it('voice present + flag on: renders, click speaks he-IL with stem and letters', () => {
        const { synth } = installSpeech([EN, HE]);
        seedReadAloud(true);
        view();
        fireEvent.click(screen.getByTestId('prep-read-aloud'));
        expect(synth.speak).toHaveBeenCalledTimes(1);
        const u = synth.speak.mock.calls[0][0] as FakeUtterance;
        expect(u.lang).toBe('he-IL');
        expect(u.voice).toBe(HE);
        for (const s of [stem.text, opA, opB, 'א.', 'ב.']) expect(u.text).toContain(s);
    });

    it('clicking while speaking stops with cancel()', () => {
        const { synth } = installSpeech([HE]);
        seedReadAloud(true);
        view();
        fireEvent.click(screen.getByTestId('prep-read-aloud'));
        synth.cancel.mockClear();
        fireEvent.click(screen.getByTestId('prep-read-aloud'));
        expect(synth.cancel).toHaveBeenCalled();
        expect(synth.speak).toHaveBeenCalledTimes(1);
    });

    it.each([[[]], [[EN]]])('no Hebrew voice (%j): hidden, no error', voices => {
        installSpeech(voices);
        seedReadAloud(true);
        view();
        expect(screen.queryByTestId('prep-read-aloud')).toBeNull();
    });

    it('speechSynthesis undefined: hidden, no error', () => {
        Reflect.deleteProperty(window, 'speechSynthesis');
        seedReadAloud(true);
        view();
        expect(screen.queryByTestId('prep-read-aloud')).toBeNull();
    });

    it('flag off (even with he-IL voice): hidden', () => {
        installSpeech([HE]);
        seedReadAloud(false);
        view();
        expect(screen.queryByTestId('prep-read-aloud')).toBeNull();
    });

    it('voiceschanged from [] to he-IL makes the button appear', () => {
        const env = installSpeech([]);
        seedReadAloud(true);
        view();
        expect(screen.queryByTestId('prep-read-aloud')).toBeNull();
        act(() => env.setVoices([HE]));
        expect(screen.getByTestId('prep-read-aloud')).toBeTruthy();
    });

    it('autoRead speaks once on mount and cancels on unmount', () => {
        const { synth } = installSpeech([HE]); seedReadAloud(true);
        const { unmount } = render(<ReadAloudButton stem={stem} options={options} niqqud={false} autoRead />, { wrapper });
        expect(synth.speak).toHaveBeenCalledTimes(1);
        synth.cancel.mockClear();
        unmount();
        expect(synth.cancel).toHaveBeenCalled();
    });
});

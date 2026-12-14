import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { PrepProgressProvider, usePrepProgress } from '../context/PrepProgressContext';
import { emptyPrepProgress, loadPrepProgress, migratePrepProgress, savePrepProgress } from '../engine/storage';
import { ReadAloudButton, buildReadAloudText } from '../components/ReadAloudButton';
import { exerciseItem, missingItem } from '../engine/arithmetic';
import { numberPictureItem } from '../engine/pictures';
import { pyramidItem } from '../engine/mathReasoning2';
import { triangleItem } from '../engine/mathReasoning4';
import { pickOptions } from '../engine/niqqud';

const wrapper = ({ children }: { children: ReactNode }) => <PrepProgressProvider profileId="kid">{children}</PrepProgressProvider>;

// Real generated items (not hand-written fixtures), so stem/option twins are authentic.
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
    class Utterance implements FakeUtterance {
        text: string; lang = ''; voice: unknown = null;
        constructor(text: string) { this.text = text; }
    }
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
        savePrepProgress('kid', { ...emptyPrepProgress(), readAloud: true });
        expect(loadPrepProgress('kid').readAloud).toBe(true);
        savePrepProgress('kid', { ...emptyPrepProgress(), readAloud: false });
        expect(loadPrepProgress('kid').readAloud).toBe(false);
        savePrepProgress('kid', emptyPrepProgress());
        expect(loadPrepProgress('kid').readAloud).toBeUndefined();
        expect(migratePrepProgress({ ...emptyPrepProgress(), readAloud: 'yes' }).readAloud).toBeUndefined();
    });

    it('context defaults readAloud to false and setReadAloud(true) persists', () => {
        const { result } = renderHook(() => usePrepProgress(), { wrapper });
        expect(result.current.readAloud).toBe(false);
        act(() => result.current.setReadAloud(true));
        expect(result.current.readAloud).toBe(true);
        expect(loadPrepProgress('kid').readAloud).toBe(true);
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
        const text = buildReadAloudText(m.stem, m.options, false);
        for (const s of ['כמה', 'שווה']) expect(text).toContain(s);
        m.options.forEach(o => expect(text).toContain(o));
    });

    it('number-picture item: reads every picture line with operators spoken', () => {
        const p = numberPictureItem(7, 2);
        const text = buildReadAloudText(p.stem, p.options, false);
        for (const line of p.stem.pictureLines ?? []) {
            for (const tok of line.split(/\s+/).filter(t => /^[^+=\-−?]+$/.test(t))) expect(text).toContain(tok);
        }
        expect(text).toContain('שווה');
    });

    it('pyramid and triangle items read their bricks/cells', () => {
        const py = pyramidItem(7, 2);
        const pyText = buildReadAloudText(py.stem, py.options, false);
        expect(pyText).toContain('כמה');
        for (const n of (py.stem.pyramid ?? []).flat().filter(c => /^\d+$/.test(c))) expect(pyText).toContain(n);
        const tr = triangleItem(7, 2);
        const trText = buildReadAloudText(tr.stem, tr.options, false);
        expect((trText.match(/ריק|כמה|\d+/g) ?? []).length).toBeGreaterThanOrEqual(6);
    });

    it('passage title and text come before the question (niqqud twin when on)', () => {
        const passage = { id: 'p', title: 'כותרת', text: 'טקסט הקטע', titleNiqqud: 'כּוֹתֶרֶת', textNiqqud: 'טֶקְסְט' };
        const s = { text: 'שאלה?', passage };
        const plain = buildReadAloudText(s, ['x'], false);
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
        const { synth } = installSpeech([HE]);
        seedReadAloud(true);
        const { unmount } = render(<ReadAloudButton stem={stem} options={options} niqqud={false} autoRead />, { wrapper });
        expect(synth.speak).toHaveBeenCalledTimes(1);
        synth.cancel.mockClear();
        unmount();
        expect(synth.cancel).toHaveBeenCalled();
    });
});

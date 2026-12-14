import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { PrepProgressProvider, usePrepProgress } from '../context/PrepProgressContext';
import { emptyPrepProgress, loadPrepProgress, migratePrepProgress, savePrepProgress } from '../engine/storage';
import { ReadAloudButton, buildReadAloudText } from '../components/ReadAloudButton';
import type { PrepStem } from '../types';

const wrapper = ({ children }: { children: ReactNode }) => <PrepProgressProvider profileId="kid">{children}</PrepProgressProvider>;

const stem: PrepStem = { text: 'כמה זה שתיים ועוד שתיים?', textNiqqud: 'כַּמָּה זֶה' };
const options = ['3', '4', '5', '6'];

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
    it('reads the stem then lettered options; niqqud twin only when on', () => {
        const plain = buildReadAloudText(stem, options, false);
        expect(plain).toContain('כמה זה שתיים ועוד שתיים?');
        for (const l of ['א.', 'ב.', 'ג.', 'ד.']) expect(plain).toContain(l);
        expect(plain.indexOf('א.')).toBeGreaterThan(plain.indexOf('שתיים'));
        expect(buildReadAloudText(stem, options, true)).toContain('כַּמָּה');
        expect(buildReadAloudText({}, ['x'], true)).toContain('א. x');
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
        expect(u.text).toContain('שתיים');
        expect(u.text).toContain('א.');
        expect(u.text).toContain('ב.');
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

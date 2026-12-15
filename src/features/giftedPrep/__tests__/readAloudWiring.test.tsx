import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { PrepProgressProvider } from '../context/PrepProgressContext';
import { emptyPrepProgress, loadPrepProgress, savePrepProgress } from '../engine/storage';
import { buildReadAloudText } from '../components/ReadAloudButton';
import { PrepHub } from '../components/PrepHub';
import { LearnSession } from '../components/LearnSession';
import { MockSection } from '../components/MockSection';
import { MockSectionB } from '../components/MockSectionB';
import { buildQuant } from '../engine/sections';
import { buildMock } from '../engine/mock';
import { buildMockB } from '../engine/mockB';
import { mulberry32 } from '../engine/prng';
import { pickOptions } from '../engine/niqqud';
import type { PrepItem } from '../types';

const { logEvent } = vi.hoisted(() => ({ logEvent: vi.fn() }));
vi.mock('@/hooks/useAnalytics', () => ({ useAnalytics: () => ({ logEvent }) }));

const KID = 'wiring-kid';
const wrapper = ({ children }: { children: ReactNode }) => <PrepProgressProvider profileId={KID}>{children}</PrepProgressProvider>;

interface FakeUtterance { text: string; lang: string; voice: unknown }
interface Voice { lang: string; name: string }
const HE: Voice = { lang: 'he-IL', name: 'Carmit' };
const EN: Voice = { lang: 'en-US', name: 'Zira' };

function installSpeech(voices: Voice[]) {
    const synth = {
        speak: vi.fn(),
        cancel: vi.fn(),
        getVoices: () => voices,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
    };
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true, writable: true });
    class Utterance implements FakeUtterance { text: string; lang = ''; voice: unknown = null; constructor(text: string) { this.text = text; } }
    vi.stubGlobal('SpeechSynthesisUtterance', Utterance);
    return synth;
}
type Synth = ReturnType<typeof installSpeech>;
const utterance = (synth: Synth, call: number) => synth.speak.mock.calls[call][0] as FakeUtterance;

/** niqqud is left absent, so the screens run with the real default (on). */
const seed = (readAloud: boolean) => savePrepProgress(KID, { ...emptyPrepProgress(), readAloud });
/** What the button must say for a real item, built from the same text the screen shows (niqqud on). */
const said = (i: PrepItem) => buildReadAloudText(i.stem, pickOptions(true, i.options, i.optionsNiqqud), true);
const click = (id: string) => fireEvent.click(screen.getByTestId(id));
const none = (id: string) => expect(screen.queryByTestId(id)).toBeNull();

const quantItems = buildQuant(mulberry32(5), 4, new Set());
const mathPart = buildMock(mulberry32(5), new Set()).find(p => p.section === 'math')!;
const partB = buildMockB(mulberry32(5), new Set()).find(p => p.section === 'quant')!;

const renderB = () => render(<MockSectionB part={partB} partIndex={0} partCount={1} onDone={vi.fn()} onQuit={vi.fn()} />, { wrapper });
/** Answers the example and opens the timed items. */
const openTimed = () => { click('prep-option-0'); click('prep-mockb-start'); };

const SCREENS: readonly [string, PrepItem, () => void][] = [
    ['LearnSession', quantItems[0], () => { render(<LearnSession section="quant" items={quantItems} onAgain={vi.fn()} onExit={vi.fn()} />, { wrapper }); }],
    ['MockSection', mathPart.items[0], () => { render(<MockSection part={mathPart} partIndex={0} partCount={1} onDone={vi.fn()} onQuit={vi.fn()} />, { wrapper }); }],
    ['MockSectionB (timed)', partB.items[0], () => { renderB(); openTimed(); }],
];

/** [case, readAloud flag, device voices] where the button must stay hidden. */
const HIDDEN: readonly [string, boolean, Voice[]][] = [['flag off', false, [HE]], ['no Hebrew voice', true, [EN]]];

beforeEach(() => localStorage.clear());
afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(window, 'speechSynthesis');
});

describe('PrepHub read-aloud switch', () => {
    it('defaults off, toggles on and persists', () => {
        installSpeech([HE]);
        render(<PrepHub onBack={vi.fn()} onLearn={vi.fn()} onMock={vi.fn()} />, { wrapper });
        const sw = screen.getByTestId('prep-read-aloud-toggle');
        expect([sw.getAttribute('role'), sw.getAttribute('aria-checked')]).toEqual(['switch', 'false']);
        expect(loadPrepProgress(KID).readAloud).toBeUndefined();
        fireEvent.click(sw);
        expect(sw.getAttribute('aria-checked')).toBe('true');
        expect(loadPrepProgress(KID).readAloud).toBe(true);
        fireEvent.click(sw);
        expect([sw.getAttribute('aria-checked'), loadPrepProgress(KID).readAloud]).toEqual(['false', false]);
        expect(screen.getByTestId('prep-niqqud-toggle').getAttribute('aria-checked')).toBe('true');
    });
});

describe.each(SCREENS)('%s read-aloud', (_, item, mount) => {
    it('flag on + he-IL voice: button shown, click speaks the item in he-IL', () => {
        const synth = installSpeech([EN, HE]);
        seed(true);
        mount();
        synth.speak.mockClear();
        click('prep-read-aloud');
        expect(synth.speak).toHaveBeenCalledTimes(1);
        const u = utterance(synth, 0);
        expect([u.lang, u.voice, u.text]).toEqual(['he-IL', HE, said(item)]);
    });

    it.each(HIDDEN)('%s: no button, never speaks', (_label, on, voices) => {
        const synth = installSpeech(voices);
        seed(on);
        mount();
        none('prep-read-aloud');
        expect(synth.speak).not.toHaveBeenCalled();
    });
});

describe('MockSectionB example auto-read', () => {
    it('reads the example once on mount, cancels on start, timed items wait for a click', () => {
        const synth = installSpeech([HE]);
        seed(true);
        renderB();
        expect(synth.speak).toHaveBeenCalledTimes(1);
        expect(utterance(synth, 0).text).toBe(said(partB.example));
        click('prep-option-0');
        expect(synth.speak).toHaveBeenCalledTimes(1);
        synth.cancel.mockClear();
        click('prep-mockb-start');
        expect(synth.cancel).toHaveBeenCalled();
        expect(synth.speak).toHaveBeenCalledTimes(1);
        click('prep-read-aloud');
        expect(synth.speak).toHaveBeenCalledTimes(2);
        expect(utterance(synth, 1).text).toBe(said(partB.items[0]));
    });

    it('flag off: the example is not read and the section runs as before', () => {
        const synth = installSpeech([HE]);
        seed(false);
        renderB();
        none('prep-read-aloud');
        openTimed();
        none('prep-read-aloud');
        expect(synth.speak).not.toHaveBeenCalled();
    });
});

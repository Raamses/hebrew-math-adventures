// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import i18n from '../../../i18n';
import { PrepProgressProvider } from '../context/PrepProgressContext';
import { emptyPrepProgress, savePrepProgress } from '../engine/storage';
import { LearnSession } from '../components/LearnSession';
import { buildQuant } from '../engine/sections';
import { mulberry32 } from '../engine/prng';

const { logEvent, playCorrect, playWrong, mockProfile } = vi.hoisted(() => ({
    logEvent: vi.fn(),
    playCorrect: vi.fn(),
    playWrong: vi.fn(),
    mockProfile: { mascotId: 'lion' as 'owl' | 'bear' | 'ant' | 'lion' },
}));
vi.mock('@/hooks/useAnalytics', () => ({ useAnalytics: () => ({ logEvent }) }));
vi.mock('@/hooks/useSoundManager', () => ({ useSoundManager: () => ({ playCorrect, playWrong }) }));
vi.mock('@/context/ProfileContext', () => ({ useProfile: () => ({ profile: { mascotId: mockProfile.mascotId } }) }));

const KID = 'warmth-kid';
const wrapper = ({ children }: { children: ReactNode }) => <PrepProgressProvider profileId={KID}>{children}</PrepProgressProvider>;
const items = buildQuant(mulberry32(5), 2, new Set());
const item = items[0];
const wrongIndex = (item.answerIndex + 1) % item.options.length;

const mount = () => render(<LearnSession section="quant" items={items} onAgain={vi.fn()} onExit={vi.fn()} />, { wrapper });
const choose = (i: number) => fireEvent.click(screen.getByTestId(`prep-option-${i}`));
const mascot = () => screen.getByTestId('mascot-container');

function installSpeech() {
    const synth = { speak: vi.fn(), cancel: vi.fn(), getVoices: () => [{ lang: 'he-IL', name: 'Carmit' }], addEventListener: vi.fn(), removeEventListener: vi.fn() };
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true, writable: true });
    class Utterance { text: string; lang = ''; voice: unknown = null; constructor(text: string) { this.text = text; } }
    vi.stubGlobal('SpeechSynthesisUtterance', Utterance);
    return synth;
}

let prevLanguage = 'he';
beforeAll(async () => {
    prevLanguage = i18n.language;
    await i18n.changeLanguage('he');
});
afterAll(async () => { await i18n.changeLanguage(prevLanguage); });
beforeEach(() => { mockProfile.mascotId = 'lion'; });
afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(window, 'speechSynthesis');
});

describe('LearnSession warmth', () => {
    it('shows the profile mascot idle before answering', () => {
        mount();
        expect(mascot().getAttribute('data-character')).toBe('lion');
        expect(mascot().getAttribute('data-emotion')).toBe('idle');
        expect(playCorrect).not.toHaveBeenCalled();
    });

    it('correct answer: happy mascot, one correct sound, locked afterwards', () => {
        mount();
        choose(item.answerIndex);
        expect(mascot().getAttribute('data-emotion')).toBe('happy');
        expect([playCorrect.mock.calls.length, playWrong.mock.calls.length]).toEqual([1, 0]);
        choose(wrongIndex);
        choose(item.answerIndex);
        expect([playCorrect.mock.calls.length, playWrong.mock.calls.length]).toEqual([1, 0]);
    });

    it('wrong answer: encouraging (never sad) mascot, one wrong sound', () => {
        mount();
        choose(wrongIndex);
        expect(mascot().getAttribute('data-emotion')).toBe('encourage');
        expect([playCorrect.mock.calls.length, playWrong.mock.calls.length]).toEqual([0, 1]);
    });

    it('autoRead: speaks once on mount when the flag is on, never when off', () => {
        const synth = installSpeech();
        savePrepProgress(KID, { ...emptyPrepProgress(), readAloud: true });
        mount();
        expect(synth.speak).toHaveBeenCalledTimes(1);
        cleanup();
        synth.speak.mockClear();
        savePrepProgress(KID, { ...emptyPrepProgress(), readAloud: false });
        mount();
        expect(synth.speak).not.toHaveBeenCalled();
    });
});

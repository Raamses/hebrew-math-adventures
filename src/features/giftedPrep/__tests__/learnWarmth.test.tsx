// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import i18n from '../../../i18n';
import type { UserProfile } from '@/types/user';
import type { UseSoundManagerOptions, UseSoundManagerReturn } from '@/hooks/useSoundManager';
import { PrepProgressProvider } from '../context/PrepProgressContext';
import { emptyPrepProgress, savePrepProgress } from '../engine/storage';
import { LearnSession } from '../components/LearnSession';
import { finishOnMedium } from '../components/LearnRoute';
import { buildQuant } from '../engine/sections';
import { mulberry32 } from '../engine/prng';
import type { Difficulty, PrepItem } from '../types';

const { logEvent, playCorrect, playWrong, useSoundManager, mockProfile } = vi.hoisted(() => {
    const playCorrect = vi.fn();
    const playWrong = vi.fn();
    const mockSound = { playCorrect, playWrong } satisfies Pick<UseSoundManagerReturn, 'playCorrect' | 'playWrong'>;
    const mockProfile: Partial<UserProfile> = {};
    return {
        logEvent: vi.fn(),
        playCorrect,
        playWrong,
        useSoundManager: vi.fn<(opts?: UseSoundManagerOptions) => typeof mockSound>(() => mockSound),
        mockProfile,
    };
});
vi.mock('@/hooks/useAnalytics', () => ({ useAnalytics: () => ({ logEvent }) }));
vi.mock('@/hooks/useSoundManager', () => ({ useSoundManager }));
vi.mock('@/context/ProfileContext', () => ({ useProfile: () => ({ profile: mockProfile }) }));

const KID = 'warmth-kid';
const wrapper = ({ children }: { children: ReactNode }) => <PrepProgressProvider profileId={KID}>{children}</PrepProgressProvider>;
const items = buildQuant(mulberry32(5), 2, new Set());
const item = items[0];
const wrongIndex = (item.answerIndex + 1) % item.options.length;

const mount = () => render(<LearnSession section="quant" items={items} onAgain={vi.fn()} onExit={vi.fn()} />, { wrapper });
const choose = (i: number) => fireEvent.click(screen.getByTestId(`prep-option-${i}`));
const mascot = () => screen.getByTestId('mascot-container');
const setProfile = (soundGarden: boolean) => {
    mockProfile.mascotId = 'lion';
    mockProfile.settings = { musicVolume: 0.8, sfxVolume: 0.8, isMuted: false, soundGarden };
};
const withDifficulty = (ds: readonly Difficulty[]): PrepItem[] => ds.map((difficulty, i) => ({ ...item, id: `fom-${i}`, difficulty }));
const diffs = (list: readonly PrepItem[]) => list.map(x => x.difficulty);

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
beforeEach(() => setProfile(true));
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

    it('header mascot is decorative: aria-hidden, non-interactive wrapper, w-12!/h-12! suffix important', () => {
        mount();
        const holder = mascot().parentElement;
        expect(holder?.getAttribute('aria-hidden')).toBe('true');
        expect(holder?.classList.contains('pointer-events-none')).toBe(true);
        expect(mascot().classList.contains('w-12!')).toBe(true);
        expect(mascot().classList.contains('h-12!')).toBe(true);
    });

    it('passes soundGardenEnabled from profile settings to useSoundManager', () => {
        mount();
        expect(useSoundManager).toHaveBeenLastCalledWith({ soundGardenEnabled: true });
        cleanup();
        setProfile(false);
        mount();
        expect(useSoundManager).toHaveBeenLastCalledWith({ soundGardenEnabled: false });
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

describe('finishOnMedium', () => {
    it('swaps a trailing d3 with the last d2, without mutating the input', () => {
        const input = withDifficulty([2, 1, 2, 1, 3]);
        const out = finishOnMedium(input);
        expect(diffs(out)).toEqual([2, 1, 3, 1, 2]);
        expect(out.map(x => x.id)).toEqual(['fom-0', 'fom-1', 'fom-4', 'fom-3', 'fom-2']);
        expect(out).not.toBe(input);
        expect(input.map(x => x.id)).toEqual(['fom-0', 'fom-1', 'fom-2', 'fom-3', 'fom-4']);
        expect(diffs(input)).toEqual([2, 1, 2, 1, 3]);
    });

    it('leaves a list ending on d1 or d2 unchanged', () => {
        for (const ds of [[3, 2, 1], [1, 3, 2]] as Difficulty[][]) {
            const input = withDifficulty(ds);
            expect(finishOnMedium(input)).toBe(input);
        }
    });

    it('leaves an all-d3 list unchanged', () => {
        const input = withDifficulty([3, 3, 3]);
        expect(finishOnMedium(input)).toBe(input);
    });
});

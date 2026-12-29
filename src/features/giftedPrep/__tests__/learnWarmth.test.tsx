// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import i18n from '../../../i18n';
import type { UserProfile } from '@/types/user';
import type { UseSoundManagerOptions, UseSoundManagerReturn } from '@/hooks/useSoundManager';
import { PrepProgressProvider } from '../context/PrepProgressContext';
import { emptyPrepProgress, loadPrepProgress, savePrepProgress } from '../engine/storage';
import { LearnSession } from '../components/LearnSession';
import { LearnRoute, LEARN_COUNT } from '../components/LearnRoute';
import { buildQuant, finishOnMedium, itemNumbers } from '../engine/sections';
import { mulberry32 } from '../engine/prng';
import type { PrepItem } from '../types';

const { logEvent, playCorrect, playWrong, useSoundManager, mockProfile, forced } = vi.hoisted(() => {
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
        forced: { items: [] as PrepItem[] },
    };
});
vi.mock('../engine/adaptiveB', async importOriginal => ({
    ...await importOriginal<typeof import('../engine/adaptiveB')>(),
    buildAdaptiveB: () => forced.items,
}));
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
const GUARD = 3;   // mirrors engine/sections.ts (not exported)
const SEEDS = Array.from({ length: 50 }, (_, i) => i + 1);
const rawFor = (seed: number): PrepItem[] => buildQuant(mulberry32(seed), LEARN_COUNT, new Set());
const optionsKey = (it: PrepItem) => it.options.join('|');
/** True when `it`, placed at `idx` of `list`, shares a number with a neighbour within GUARD (ignoring the `skip` slots). */
const clashesAt = (list: readonly PrepItem[], idx: number, skip: readonly number[]) => {
    const nums = new Set(itemNumbers(list[idx]));
    return list.some((other, j) => j !== idx && !skip.includes(j) && Math.abs(j - idx) <= GUARD && itemNumbers(other).some(n => nums.has(n)));
};
const swappedSeed = SEEDS.find(seed => {
    const raw = rawFor(seed);
    const out = finishOnMedium(raw);
    return out !== raw && optionsKey(out[out.length - 1]) !== optionsKey(raw[raw.length - 1]);
});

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

    it('wrong answer: first tap is a retry (hint, eliminated, encourage); second wrong tap reveals', () => {
        mount();
        choose(wrongIndex);
        const opt = screen.getByTestId(`prep-option-${wrongIndex}`);
        expect(screen.getByTestId('prep-retry-hint')).toBeTruthy();
        expect(opt.getAttribute('data-eliminated')).toBe('true');
        expect((opt as HTMLButtonElement).disabled).toBe(true);
        expect(mascot().getAttribute('data-emotion')).toBe('encourage');
        expect(screen.queryByTestId('prep-feedback')).toBeNull();
        expect([playCorrect.mock.calls.length, playWrong.mock.calls.length]).toEqual([0, 1]);

        const other = [0, 1, 2, 3].find(i => i !== item.answerIndex && i !== wrongIndex && i < item.options.length) ?? wrongIndex;
        choose(other);
        expect(screen.getByTestId('prep-feedback')).toBeTruthy();
        expect(screen.getByTestId('prep-explanation')).toBeTruthy();
        expect(screen.queryByTestId('prep-retry-hint')).toBeNull();
        expect(mascot().getAttribute('data-emotion')).toBe('encourage');
        expect([playCorrect.mock.calls.length, playWrong.mock.calls.length]).toEqual([0, 2]);
    });

    it('retry then right: no attempt recorded on the first tap, one correct attempt after the second', () => {
        mount();
        choose(wrongIndex);
        expect(loadPrepProgress(KID).attempts).toHaveLength(0);
        choose(item.answerIndex);
        expect(playCorrect).toHaveBeenCalledTimes(1);
        expect(screen.queryByTestId('prep-retry-hint')).toBeNull();
        expect(screen.getByTestId('prep-feedback')).toBeTruthy();
        const { attempts } = loadPrepProgress(KID);
        expect(attempts).toHaveLength(1);
        expect(attempts[0].correct).toBe(true);
    });

    it('advancing clears the retry hint and elimination on the next item', () => {
        mount();
        choose(wrongIndex);
        choose(item.answerIndex);
        fireEvent.click(screen.getByTestId('prep-next'));
        expect(screen.queryByTestId('prep-retry-hint')).toBeNull();
        for (let i = 0; i < items[1].options.length; i++) {
            expect(screen.getByTestId(`prep-option-${i}`).getAttribute('data-eliminated')).toBeNull();
        }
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

describe('finishOnMedium (real buildQuant sessions)', () => {
    it('finds a seed whose d3 tail gets swapped', () => {
        expect(swappedSeed).toBeDefined();
    });

    it('swaps a d3 tail with a d2 item without mutating the input', () => {
        const raw = rawFor(swappedSeed ?? 1);
        const ids = raw.map(x => x.id);
        const out = finishOnMedium(raw);
        expect(out).not.toBe(raw);
        expect(out[out.length - 1].difficulty).toBe(2);
        expect(raw.map(x => x.id)).toEqual(ids);
        expect(raw[raw.length - 1].difficulty).toBe(3);
        expect(out.map(x => x.id).sort()).toEqual([...ids].sort());
    });

    it('never introduces a new repetition-guard clash (seeds 1..50)', () => {
        let swaps = 0;
        for (const seed of SEEDS) {
            const raw = rawFor(seed);
            const out = finishOnMedium(raw);
            if (out === raw) continue;
            swaps++;
            const moved = out.map((_, i) => i).filter(i => out[i] !== raw[i]);
            expect(moved).toHaveLength(2);
            for (const idx of moved) {
                if (!clashesAt(raw, idx, moved)) expect(clashesAt(out, idx, moved), `seed ${seed} idx ${idx}`).toBe(false);
            }
        }
        expect(swaps).toBeGreaterThan(0);
    });

    it('leaves a list ending on d1 or d2, and an all-d3 list, unchanged', () => {
        const raw = rawFor(1);
        for (const list of [raw.slice(0, 4), raw.slice(0, 6), raw.slice(9)]) {
            expect(finishOnMedium(list)).toBe(list);
        }
    });
});

describe('LearnRoute applies finishOnMedium', () => {
    it('ends the session on the swapped (medium) item, not the raw d3 tail', () => {
        const raw = rawFor(swappedSeed ?? 1);
        const expected = finishOnMedium(raw);
        forced.items = raw;
        render(<LearnRoute section="quant" onAgain={vi.fn()} onExit={vi.fn()} />, { wrapper });
        for (const it of expected.slice(0, -1)) {
            choose(it.answerIndex);
            fireEvent.click(screen.getByTestId('prep-next'));
        }
        const lastItem = expected[expected.length - 1];
        lastItem.options.forEach((opt, i) => expect(screen.getByTestId(`prep-option-${i}`).textContent).toContain(opt));
        expect(optionsKey(lastItem)).not.toBe(optionsKey(raw[raw.length - 1]));
    });
});

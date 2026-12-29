// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { Mascot, type MascotCharacter, type MascotEmotion } from '../Mascot';

const CHARACTERS: MascotCharacter[] = ['owl', 'bear', 'ant', 'lion'];
const EMOTIONS: MascotEmotion[] = ['idle', 'happy', 'sad', 'thinking', 'excited', 'encourage'];

afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe('Mascot', () => {
    it.each(
        CHARACTERS.flatMap((character) => EMOTIONS.map((emotion) => [character, emotion] as const)),
    )('renders %s / %s with test hooks', (character, emotion) => {
        render(<Mascot character={character} emotion={emotion} />);
        const container = screen.getByTestId('mascot-container');
        expect(container.getAttribute('data-character')).toBe(character);
        expect(container.getAttribute('data-emotion')).toBe(emotion);
    });

    it.each(['ant', 'lion'] as const)('%s mouth path differs for happy / sad / idle', (character) => {
        const mouthFor = (emotion: MascotEmotion): string | null => {
            const { unmount } = render(<Mascot character={character} emotion={emotion} />);
            const d = screen.getByTestId('mascot-mouth').getAttribute('d');
            unmount();
            return d;
        };
        const happy = mouthFor('happy');
        const sad = mouthFor('sad');
        const idle = mouthFor('idle');
        const encourage = mouthFor('encourage');
        expect(new Set([happy, sad, idle]).size).toBe(3);
        expect(encourage).toBe(happy);
    });

    it.each(['ant', 'lion'] as const)('%s applies thinking head tilt only for thinking', (character) => {
        const { unmount } = render(<Mascot character={character} emotion="thinking" />);
        expect(screen.getByTestId('mascot-head').getAttribute('transform')).toBe('rotate(-6, 100, 100)');
        unmount();

        render(<Mascot character={character} emotion="idle" />);
        expect(screen.getByTestId('mascot-head').getAttribute('transform')).toBeNull();
    });

    it('useBlink clears its timers on unmount', () => {
        vi.useFakeTimers();
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const { unmount } = render(<Mascot character="owl" emotion="idle" />);
        unmount();
        vi.advanceTimersByTime(10000);
        expect(vi.getTimerCount()).toBe(0);
        expect(errorSpy).not.toHaveBeenCalled();
    });
});

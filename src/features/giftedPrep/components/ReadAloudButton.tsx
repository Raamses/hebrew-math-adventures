import { useCallback, useEffect, useState } from 'react';
import { Square, Volume2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { PrepStem } from '../types';
import { pickText } from '../engine/niqqud';
import { usePrepT } from '../hooks/usePrepT';
import { usePrepProgress } from '../context/PrepProgressContext';
import { OPTION_LABELS } from './OptionList';

function getSynth(): SpeechSynthesis | null {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    return window.speechSynthesis || null;
}

function pickHebrewVoice(synth: SpeechSynthesis | null): SpeechSynthesisVoice | null {
    if (!synth) return null;
    const voices = synth.getVoices();
    return voices.find(v => v.lang.toLowerCase() === 'he-il')
        ?? voices.find(v => v.lang.toLowerCase().startsWith('he'))
        ?? null;
}

/** The device's Hebrew voice, or null (no voice, or no Web Speech). Re-checked on `voiceschanged`. */
// eslint-disable-next-line react-refresh/only-export-components
export function useHebrewVoice(): SpeechSynthesisVoice | null {
    const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(() => pickHebrewVoice(getSynth()));
    useEffect(() => {
        const synth = getSynth();
        if (!synth) return;
        const refresh = () => setVoice(pickHebrewVoice(synth));
        if (typeof synth.addEventListener !== 'function') return;
        synth.addEventListener('voiceschanged', refresh);
        return () => synth.removeEventListener?.('voiceschanged', refresh);
    }, []);
    return voice;
}

/** Math/analogy symbols spoken as Hebrew words (equations, picture lines, analogies). */
function speakSymbols(s: string): string {
    return s
        .replace(/::/g, ' כמו ')
        .replace(/\s:\s/g, ' לעומת ')
        .replace(/\+/g, ' ועוד ')
        .replace(/(^|\s)[-−](?=\s|$)/g, ' פחות ')
        .replace(/×/g, ' כפול ')
        .replace(/÷/g, ' לחלק ')
        .replace(/=/g, ' שווה ')
        .replace(/\?/g, ' כמה ')
        .replace(/\s+/g, ' ')
        .trim();
}

const ICON_NOUNS: Record<string, string> = {
    '🍎': 'תפוח', '🍌': 'בננה', '⭐': 'כוכב', '🐟': 'דג', '🎈': 'בלון', '🍓': 'תות', '⚽': 'כדור', '🌸': 'פרח',
};
const ICON_RE = new RegExp(`[ \\t]*(${Object.keys(ICON_NOUNS).join('|')})\\uFE0F?[ \\t]*`, 'g');

/** The closed picture-icon set (engine/pictures.ts) spoken as Hebrew nouns. */
function speakIcons(s: string): string {
    return s.replace(ICON_RE, (_, icon: string) => ` ${ICON_NOUNS[icon]} `).trim();
}

const brick = (c: string) => (c === '' ? 'ריק' : c === '?' ? 'כמה' : c);
const speakOption = (o: string) => (/[+\-−×÷=]/.test(o) || o.includes('::') ? speakSymbols(o) : o);

/** Speech text: passage, question, equation/puzzle parts, then each option behind its Hebrew letter. Stays on the device. */
// eslint-disable-next-line react-refresh/only-export-components
export function buildReadAloudText(stem: PrepStem, options: readonly string[], niqqud: boolean): string {
    const pass = stem.passage;
    const passage = pass
        ? [pickText(niqqud, pass.title, pass.titleNiqqud), pickText(niqqud, pass.text, pass.textNiqqud)]
        : [];
    const iconless = speakIcons(pickText(niqqud, stem.text ?? '', stem.textNiqqud));
    // Only analogy stems ("a : b :: c : ?") need symbols spoken; plain questions keep their "?".
    const stemText = iconless.includes('::') ? speakSymbols(iconless) : iconless;
    const parts = [
        ...passage,
        stemText,
        stem.equation ? speakSymbols(stem.equation) : '',
        ...(stem.pictureLines ?? []).map(l => speakSymbols(speakIcons(l))),
        ...(stem.pyramid ?? []).map(row => row.map(brick).join(', ')),
        stem.triangle ? stem.triangle.map(brick).join(', ') : '',
        stem.series ? stem.series.map(brick).join(', ') : '',
    ];
    const lines = options.map((o, i) => `${OPTION_LABELS[i] ?? String(i + 1)}. ${speakOption(o)}`);
    return [...parts, ...lines].filter(Boolean).join('\n');
}

interface ReadAloudButtonProps {
    readonly stem: PrepStem;
    readonly options: readonly string[];
    readonly niqqud: boolean;
    readonly autoRead?: boolean;
}

/** Sibling of ItemStem (ADR Stage B §7). Hidden unless the flag is on and a Hebrew voice exists. */
export function ReadAloudButton({ stem, options, niqqud, autoRead }: ReadAloudButtonProps) {
    const { readAloud } = usePrepProgress();
    const voice = useHebrewVoice();
    const { t } = usePrepT();
    const [speaking, setSpeaking] = useState(false);
    const active = readAloud && voice !== null;
    const text = buildReadAloudText(stem, options, niqqud);

    const speak = useCallback(() => {
        const synth = getSynth();
        if (!synth || !voice) return;
        synth.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'he-IL';
        u.voice = voice;
        u.onstart = () => setSpeaking(true);
        u.onend = () => setSpeaking(false);
        u.onerror = () => setSpeaking(false);
        synth.speak(u);
    }, [text, voice]);

    // Click sets speaking optimistically; onend/onerror clear it, and autoRead waits for onstart.
    const start = useCallback(() => {
        speak();
        setSpeaking(true);
    }, [speak]);

    const stop = useCallback(() => {
        getSynth()?.cancel();
        setSpeaking(false);
    }, []);

    useEffect(() => {
        if (!active) return;
        if (autoRead) speak();
        return () => getSynth()?.cancel();
    }, [active, autoRead, speak]);

    if (!active) return null;
    return (
        <button
            type="button"
            data-testid="prep-read-aloud"
            onClick={speaking ? stop : start}
            className={cn(
                'inline-flex min-h-[44px] items-center gap-2 rounded-full px-4 font-bold',
                speaking ? 'bg-amber-100 text-amber-800' : 'bg-sky-100 text-sky-800',
            )}
        >
            {speaking ? <Square size={18} aria-hidden /> : <Volume2 size={18} aria-hidden />}
            <span>{speaking ? t($ => $.prep.readAloud.stop) : t($ => $.prep.readAloud.listen)}</span>
        </button>
    );
}

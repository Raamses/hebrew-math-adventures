import type { Difficulty, PrepItem } from '../types';
import { ltr } from './arithmeticExplain';
import { choiceItem } from './mathBuild';
import { fillPair, joinPairs, reasonPair, type Pair } from './mathText';
import { intBetween, mulberry32, pick, shuffled, type Rng } from './prng';

// ── "I'm thinking of a number" with 2-3 clues (split from mathReasoning3.ts; behaviour unchanged) ──

type ClueKind = 'even' | 'odd' | 'gt' | 'lt' | 'tens' | 'ones' | 'digitSum';
interface Clue { readonly kind: ClueKind; readonly n: number }

const tensOf = (v: number) => Math.floor(v / 10);
export const clueHolds = (c: Clue, v: number): boolean => ({
    even: v % 2 === 0, odd: v % 2 === 1, gt: v > c.n, lt: v < c.n,
    tens: tensOf(v) === c.n, ones: v % 10 === c.n, digitSum: tensOf(v) + (v % 10) === c.n,
})[c.kind];

/** A clue the key satisfies. */
function clueFor(rng: Rng, kind: ClueKind, key: number): Clue {
    switch (kind) {
        case 'gt': return { kind, n: key - intBetween(rng, 3, 15) };
        case 'lt': return { kind, n: key + intBetween(rng, 3, 15) };
        case 'tens': return { kind, n: tensOf(key) };
        case 'ones': return { kind, n: key % 10 };
        case 'digitSum': return { kind, n: tensOf(key) + (key % 10) };
        default: return { kind, n: 0 };
    }
}

/** 'parity' becomes even or odd, whichever the key is. */
type ClueSlot = Exclude<ClueKind, 'even' | 'odd'> | 'parity';
const CLUE_SETS: Readonly<Record<Difficulty, readonly (readonly ClueSlot[])[]>> = {
    1: [['parity', 'tens'], ['parity', 'gt'], ['ones', 'gt']],
    2: [['parity', 'gt', 'tens'], ['parity', 'lt', 'digitSum'], ['ones', 'gt', 'lt']],
    3: [['parity', 'gt', 'digitSum'], ['gt', 'lt', 'digitSum'], ['parity', 'lt', 'digitSum']],
};

export function cluesItem(seed: number, difficulty: Difficulty): PrepItem {
    const rng = mulberry32(seed);
    const set = pick(rng, CLUE_SETS[difficulty]);
    for (;;) {
        const key = intBetween(rng, 12, 98);
        const clues = set.map(k => clueFor(rng, k === 'parity' ? (key % 2 ? 'odd' : 'even') : k, key));
        if (clues.some(c => (c.kind === 'gt' && c.n < 1) || (c.kind === 'lt' && c.n > 100))) continue;
        // each wrong option breaks exactly one clue and keeps the others: the child missed that one clue
        const near = Array.from({ length: 89 }, (_, i) => i + 10).filter(v => v !== key);
        const wrong = clues.map(broken => shuffled(rng, near).find(v => !clueHolds(broken, v) && clues.every(c => c === broken || clueHolds(c, v))));
        while (clues.length === 2 && wrong.length < 3) wrong.push(shuffled(rng, near).find(v => clues.filter(c => !clueHolds(c, v)).length === 2));
        if (wrong.some(v => v === undefined) || new Set(wrong).size !== 3) continue;
        const parts: Pair[] = clues.map(c => fillPair(reasonPair('clues', c.kind), { n: c.n })).map(p => [p.text!, p.textNiqqud!]);
        const text = joinPairs(reasonPair('clues', 'intro'), ...parts, reasonPair('clues', 'ask'));
        return choiceItem(rng, seed, difficulty, {
            kind: 'math-clues', skill: 'clues', stem: { text: text[0], textNiqqud: text[1] },
            options: [key, ...(wrong as number[])].map(String),
            explanation: `בודקים כל מספר מול כל מה שנאמר. רק ${key} מתאים לכולם. `
                + (wrong as number[]).map(v => `${v} לא מתאים, כי ${whyNot(clues.find(c => !clueHolds(c, v))!, v)}`).join('; ') + '.',
        });
    }
}

function whyNot(c: Clue, v: number): string {
    switch (c.kind) {
        case 'even': return 'הוא אי־זוגי';
        case 'odd': return 'הוא זוגי';
        case 'gt': return `הוא לא גדול מ־${c.n}`;
        case 'lt': return `הוא לא קטן מ־${c.n}`;
        case 'tens': return `ספרת העשרות שלו היא ${tensOf(v)}`;
        case 'ones': return `ספרת האחדות שלו היא ${v % 10}`;
        case 'digitSum': return v % 10 === 0
            ? `סכום הספרות שלו הוא ${tensOf(v)}, לא ${c.n}`
            : `${ltr(`${tensOf(v)} + ${v % 10} = ${tensOf(v) + (v % 10)}`)}, לא ${c.n}`;
    }
}

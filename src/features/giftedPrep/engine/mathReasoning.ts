import type { Difficulty, PrepItem } from '../types';
import { ltr } from './arithmeticExplain';
import { numericItem } from './mathBuild';
import { joinPairs, reasonPair } from './mathText';
import { fill, ints, stem } from './mathReasoningPosCount';
import { intBetween, mulberry32, pick } from './prng';

/**
 * Non-routine reasoning (C3): small numbers, but each type needs one insight that plain arithmetic does
 * not give: undo the steps from the end, take the difference away and halve, count the person or post
 * only once, or list the cases in order. Every distractor is the result of one named wrong path.
 * Positions and systematic counting live in mathReasoningPosCount.ts and are re-exported here.
 */

export { positionItem, countingItem, coinWays } from './mathReasoningPosCount';

// ── Work backwards: "I added 4, then doubled it, then took away 6, and got 20" ──

type Op = 'add' | 'sub' | 'double' | 'half';
interface Step { readonly op: Op; readonly n: number }

const forward = (x: number, s: Step) => (s.op === 'add' ? x + s.n : s.op === 'sub' ? x - s.n : s.op === 'double' ? 2 * x : x / 2);
const undo = (x: number, s: Step) => (s.op === 'add' ? x - s.n : s.op === 'sub' ? x + s.n : s.op === 'double' ? x / 2 : 2 * x);
const run = (x: number, steps: readonly Step[], f: (v: number, s: Step) => number) => steps.reduce(f, x);

/** Step shapes per level: 'pm' is add or sub. d1 two +/- steps, d2 one doubling or halving, d3 three steps. */
const SHAPES: Readonly<Record<Difficulty, readonly (readonly ('pm' | 'double' | 'half')[])[]>> = {
    1: [['pm', 'pm']],
    2: [['double', 'pm'], ['pm', 'double'], ['half', 'pm'], ['pm', 'half']],
    3: [['pm', 'double', 'pm'], ['half', 'pm', 'double'], ['pm', 'half', 'pm'], ['double', 'pm', 'half']],
};

function undoSentence(s: Step, v: number): string {
    const w = undo(v, s);
    if (s.op === 'add') return `הוספתי ${s.n}, אז מורידים ${s.n}: ${ltr(`${v} − ${s.n} = ${w}`)}.`;
    if (s.op === 'sub') return `הורדתי ${s.n}, אז מוסיפים ${s.n}: ${ltr(`${v} + ${s.n} = ${w}`)}.`;
    if (s.op === 'double') return `חיברתי אותו לעצמו, אז לוקחים חצי: החצי של ${v} הוא ${w}, כי ${ltr(`${w} + ${w} = ${v}`)}.`;
    return `לקחתי חצי, אז מחברים אותו לעצמו: ${ltr(`${v} + ${v} = ${w}`)}.`;
}

export function backwardsItem(seed: number, difficulty: Difficulty): PrepItem {
    const rng = mulberry32(seed);
    const shape = pick(rng, SHAPES[difficulty]);
    for (;;) {
        const x = intBetween(rng, 2, difficulty === 1 ? 40 : 30);
        const steps: Step[] = shape.map(k => (k === 'pm'
            ? { op: rng() < 0.5 ? 'add' : 'sub', n: intBetween(rng, 2, difficulty === 1 ? 15 : 12) }
            : { op: k, n: 0 }));
        // every number on the way is a whole number between 1 and 100, and the steps do not cancel out
        const path = steps.reduce<number[]>((acc, s) => [...acc, forward(acc[acc.length - 1], s)], [x]);
        if (path.some(v => !Number.isInteger(v) || v < 1 || v > 100)) continue;
        const r = path[path.length - 1];
        if (r === x || (steps.length === 2 && steps.every(s => s.op === 'add' || s.op === 'sub') && steps[0].op === steps[1].op)) continue;
        const hasScale = steps.some(s => s.op === 'double' || s.op === 'half');
        const slips = ints([
            run(r, steps, forward), // did the same steps again instead of undoing them
            run(r, steps, undo), // undid them, but from the first step instead of from the end
            undo(r, steps[steps.length - 1]), // undid only the last step
            ...(hasScale ? [run(r, [...steps].reverse().filter(s => s.op === 'add' || s.op === 'sub'), undo)] : []), // skipped the halving/doubling
        ], x);
        const parts = steps.flatMap((s, i) => [
            ...(i > 0 ? [reasonPair('backwards', 'then')] : []),
            fill(reasonPair('backwards', s.op), { n: s.n }),
        ]);
        const text = joinPairs(reasonPair('backwards', 'intro'), ...parts, fill(reasonPair('backwards', 'end'), { r }));
        const back = [...steps].reverse();
        const values = back.reduce<number[]>((acc, s) => [...acc, undo(acc[acc.length - 1], s)], [r]);
        return numericItem(rng, seed, difficulty, {
            kind: 'math-backwards', skill: 'work-backwards', stem: stem(text), answer: x, slips,
            explanation: `הולכים אחורה מהסוף, ובכל צעד עושים את ההפך. `
                + back.map((s, i) => undoSentence(s, values[i])).join(' ')
                + ` המספר שחשבתי עליו הוא ${x}.`,
        });
    }
}

// ── Sum and difference: "together 20, one has 6 more" -> take the 6 away, then halve ──

const SD_CONTEXTS = ['numbers', 'marbles', 'cookies'] as const;

export function sumDifferenceItem(seed: number, difficulty: Difficulty): PrepItem {
    const rng = mulberry32(seed);
    const [aLo, aHi, dLo, dHi] = difficulty === 1 ? [2, 8, 2, 6] : difficulty === 2 ? [5, 20, 2, 15] : [10, 35, 5, 25];
    const small = intBetween(rng, aLo, aHi);
    let d = intBetween(rng, dLo, dHi);
    // difference = smaller part would make "forgot to halve" land on the bigger part
    if (d === small) d = d === dHi ? dLo : d + 1;
    const big = small + d, s = small + big;
    const askBig = rng() < 0.5;
    const ctx = pick(rng, SD_CONTEXTS);
    const answer = askBig ? big : small;
    const slips = ints([
        s / 2, // shared the total equally and ignored the difference
        s - d, // took the difference away but forgot to halve
        askBig ? small : big, // found the other one
        askBig ? s + d : d,
    ], answer);
    return numericItem(rng, seed, difficulty, {
        kind: 'math-sum-difference', skill: 'sum-difference',
        stem: stem(fill(reasonPair('sumDifference', `${ctx}${askBig ? 'Big' : 'Small'}` as 'numbersBig'), { s, d })),
        answer, slips,
        explanation: `אם מורידים מהגדול את ה־${d} העודפים, שני החלקים שווים, וביחד הם ${ltr(`${s} − ${d} = ${2 * small}`)}. `
            + `כל חלק הוא חצי: ${ltr(`${small} + ${small} = ${2 * small}`)}, אז הקטן הוא ${small}. `
            + `הגדול: ${ltr(`${small} + ${d} = ${big}`)}. בדיקה: ${ltr(`${small} + ${big} = ${s}`)}.`,
    });
}

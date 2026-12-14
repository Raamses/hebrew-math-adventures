import type { Difficulty, PrepItem } from '../types';
import mathNiqqud from '../content/he/math-niqqud.json';
import { canon, label } from './figures';
import { oddPuzzle } from './figureGrid';
import { matrixV2Puzzle } from './figureGrid2';
import { analogyPuzzle } from './figureAnalogy';
import type { FigurePuzzle } from './figureSeries';
import { mulberry32, shuffled, type Rng } from './prng';

/**
 * Stage-B figural items (ADR 2026-12-gifted-prep-stage-b §2). The family comes from the caller, not from the
 * puzzle's `kind`, and sets the skill (`figure-<family>`), the id prefix and the existing stem. Options, drawn
 * option figures and the answer slot are built as in `figureItem` (pictures.ts, Stage A, not edited here).
 * B3 adds `'series'` (figureSeries2.ts).
 */
export type FiguralFamily = 'matrix' | 'odd' | 'analogy';

const MAKERS: Readonly<Record<FiguralFamily, (rng: Rng, difficulty: Difficulty) => FigurePuzzle>> = {
    // v2 matrices only: the v1 matrixPuzzle stays in the Stage-A math mix (ADR §5 "clean split")
    matrix: matrixV2Puzzle,
    odd: oddPuzzle,
    analogy: analogyPuzzle,
};

export function figuralItem(seed: number, difficulty: Difficulty, family: FiguralFamily): PrepItem {
    const rng = mulberry32(seed);
    const p = MAKERS[family](rng, difficulty);
    const order = shuffled(rng, [0, 1, 2, 3]);
    const [text, textNiqqud] = mathNiqqud.figureStems[family];
    return {
        id: `figural-${family}:${difficulty}:${seed}`,
        kind: 'math-picture',
        section: 'figural',
        skill: `figure-${family}`,
        difficulty,
        stem: { text, textNiqqud, ...(p.board.cells.length ? { figures: p.board } : {}) },
        options: order.map(i => label(p.options[i])),
        optionFigures: order.map(i => canon(p.options[i])),
        answerIndex: order.indexOf(0),
        explanation: p.explanation,
        source: 'procedural',
        seed,
    };
}

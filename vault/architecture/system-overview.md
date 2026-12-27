---
type: architecture
project: hebrew-math-adventures
updated: 2026-12-27
tags: [architecture, system, dataflow]
---

# System Overview & Data Flow

## Architecture pattern: Director-Module
Adaptive learning engine uses a "Smart Director" (`GameDirector`) that adjusts difficulty in real time based on performance, feeding `ProblemFactory` / `MathModule`.

## High-level data flow
```mermaid
flowchart TD
    UI[App.tsx Router] --> Saga[SagaMap.tsx]
    Saga --> Practice[PracticeMode.tsx]
    Saga --> Sensory[BubbleGame.tsx]
    Saga --> Lesson[LessonModal.tsx]
    Saga --> Parent[ParentDashboard.tsx]
    Practice --> Director[GameDirector]
    Director --> Factory[ProblemFactory]
    Factory --> MathMod[MathModule]
    Practice --> Mascot[Mascot.tsx]
    Practice --> Hints[HintVisualizer.tsx]
    Practice --> Sound[useSound.ts]
    Practice --> Analytics[useAnalytics.ts]
    Practice --> i18n[i18next]
```

## State & persistence
- **Context**: `ProfileContext`, `ProgressContext`, `ThemeContext` — global config/persistence.
- **localStorage keys**: `hebrew-math-profiles` (profiles), `hebrew_game_saga_progress_v1_<id>` (progress), themes.
- No backend login required — offline-first.

## Key engines (`src/engines/`)
- `MathModule.ts` / `ProblemFactory.ts` — problem generation (Bag Deck).
- `GameDirector.ts` — adaptive difficulty (rescue/challenge).
- `bubble/useGameEngine.ts` + `strategies/MathStrategy.ts` — bubble spawn engine.
- `invader/` — Math Invaders arcade mode.
- `SensoryFactory.ts` — sensory mode factory.
- `LessonEngine.ts` — story lessons.

### Problem-type routing & bounds (W1.6, 2026-12)
- `MathModule.getFactoryForType` routes every `compar*` type (`compare`, `comparison`, `comparison_simple`, `comparison_complex` — live node `n5_3`) to `ComparisonFactory`, so `comparison` no longer falls through to plain addition.
- `MathModule.generateProblem` honors `params.supportedTypes` (a `Set` or an array) when picking a type. `MathBehaviorStrategy` passes `MathModule.BUBBLE_SUPPORTED_TYPES` on every generation path (main, relaxed anti-repeat, adjacent-level fallback), so bubbles never get `compare`/`series`/`word`. This narrows the level-3 bubble pool from 7 types to 4 (`addition_simple`, `sub_simple`, `addition_carry`, `sub_borrow`).
- Open: with no `max`, bubble `addition_carry` can still produce sums up to 1198, above the `999` distractor clamp in `MathStrategy`. Passing `max: 999` is **not** the fix: `max` sets the operand range in `ArithmeticFactory` (`addition_simple`/`sub_simple`/`multiplication`/`division` would scale up to 999), and Director challenge mode multiplies it further.
- Math Invaders (`useInvaderEngine`) passes `MathModule.BUBBLE_SUPPORTED_TYPES` and no longer injects `'compare'` for diversity (it still injects `series` at level ≥ 2). `extractNumericAnswer` swaps any non-numeric answer for `2 + 3 = ?` / `5`, so `NaN` never enters invader state. `generateDistractors` returns `[1..count]` for a non-finite input, and its padding loop is capped at `count * 10` passes, so it cannot hang.
- `MathBehaviorStrategy` `FALLBACK_PROBLEM` perturbation alternates `1+2=3` ↔ `2+1=3` (the old branches mapped `2+1` back onto itself).
- `ProblemFactory`: `sub_zero` respects `maxLimit` (`< 110` → round-ten minus a digit; `< 1000` → `h0o` with `num1 <= max`); `addition_carry` sends `maxLimit < 300` straight to `onesCarryPair` (no 3-digit pair with a carry fits below 300, so `200..299` no longer burns 50 loop iterations).

## Firebase
- Hosting (primary deploy). Analytics (env-safe fallback to console mock via `src/lib/logger.ts`).
- Security: no `dangerouslySetInnerHTML`; validate all Firestore/Storage writes.

## Related projects
- **[[projects/log-analyzer]]** — generic log analyzer SPA (Raamses/log_analyzer_electron_prompt)

## Full feature inventory
See [[architecture/feature-inventory]] for the complete per-feature status table (works / partial / broken) with file locations.

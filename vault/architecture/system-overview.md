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

### W1.6a — bounds & invader guards (2026-12)
- `ProblemFactory`: `ARITHMETIC_CARRY` goes straight to `onesCarryPair` for `maxLimit < 300` (two 3-digit operands with a hundreds carry sum to >= 300, so the 3-digit loop can't succeed there). `SUBTRACTION_ZERO` respects `maxLimit`: `< 2` → explicit floor `2 - 1 = 1` (`'simple'`); `2..9` → plain subtraction relabelled `'simple'`; `10..19` → zero-crossing `10 - n`; `20..109` → round ten minus a single digit; `110..999` → zero tens digit; `>= 1000`/undefined → original 3-digit behaviour.
- `useInvaderEngine`: exports `extractNumericAnswer` (finite number or `null`) and `generateDistractors` (non-finite `correct` returns `[1..count]` immediately; pad loop bounded at `count * 10`, then a deterministic top-up so it always returns exactly `count`, even for negative `correct`). `spawnEquation`/`spawnBoss` share `generateNumericProblem`: up to 3 `generateProblem()` attempts for a numeric answer, else a matching fallback `ArithmeticProblem` `2 + 3` (`'2 + 3 = ?'` / `5`) stored in `currentProblemRef`. The dead `compare` branch in `formatEquation` is removed.
- **Zero routing changes in W1.6a.** `W1.6b` wires `supportedTypes` across untyped callers; `W1.6c` switches `compar*` routing.

## Firebase
- Hosting (primary deploy). Analytics (env-safe fallback to console mock via `src/lib/logger.ts`).
- Security: no `dangerouslySetInnerHTML`; validate all Firestore/Storage writes.

## Related projects
- **[[projects/log-analyzer]]** — generic log analyzer SPA (Raamses/log_analyzer_electron_prompt)

## Full feature inventory
See [[architecture/feature-inventory]] for the complete per-feature status table (works / partial / broken) with file locations.

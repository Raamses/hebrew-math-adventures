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
- `MathModule.getFactoryForType` routes every `compar*` type (`compare`, `comparison`, `comparison_simple`) to `ComparisonFactory` — `comparison` no longer falls through to plain addition.
- `MathModule.generateProblem` honors `params.supportedTypes` (a `Set` or an array) when picking a type; `MathBehaviorStrategy` passes `MathModule.BUBBLE_SUPPORTED_TYPES` on every generation path (main, relaxed anti-repeat, adjacent-level fallback), so bubbles never get `compare`/`series`/`word`.
- `MathBehaviorStrategy` `FALLBACK_PROBLEM` perturbation alternates `1+2=3` ↔ `2+1=3` (the old branches mapped `2+1` back onto itself).
- `ProblemFactory`: `sub_zero` respects `maxLimit` (`< 110` → round-ten minus a digit; `< 1000` → `h0o` with `num1 <= max`); `addition_carry` sends `maxLimit < 300` straight to `onesCarryPair` (no 3-digit pair with a carry fits below 300, so `200..299` no longer burns 50 loop iterations).

## Firebase
- Hosting (primary deploy). Analytics (env-safe fallback to console mock via `src/lib/logger.ts`).
- Security: no `dangerouslySetInnerHTML`; validate all Firestore/Storage writes.

## Related projects
- **[[projects/log-analyzer]]** — generic log analyzer SPA (Raamses/log_analyzer_electron_prompt)

## Full feature inventory
See [[architecture/feature-inventory]] for the complete per-feature status table (works / partial / broken) with file locations.

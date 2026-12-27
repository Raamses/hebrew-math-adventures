---
type: roadmap
project: hebrew-math-adventures
updated: 2026-12-27
tags: [roadmap, issues, known]
---

# Known Issues & Watch Items

> **Model:** glm-5.2 (direct — Claude OAuth expired, Gemini IneligibleTierError; both delegations failed)
> **Delegation note:** `ask-claude --escalate` failed (OAuth session expired). `gemini` failed (IneligibleTierError — client no longer supported). Artifact built from direct analysis of git log, test output, build output, and vault files.

## 2026-12-27 — P0 `unit-progression` hang: root cause found, ✅ merged in PR #363 (6c719c6); follow-ups merged in W1.6a/b/c (#367, #370, #371)

- **Symptom:** all 5 nightly E2E failures Dec 22-26 on `n1_10` (`unit-progression`), plus real tab freezes for ages 6-7 on the mixed CHALLENGE nodes `n1_9`, `n1_10`, `n2_9`, `n2_10` (`config: { max: 10 | 20 }`, no fixed `type`).
- **Root cause 1 — `src/engines/ProblemFactory.ts` `addition_carry` infinite loop:** the rejection loop drew `num1`, `num2` from `100..max+99` and required `(num1 % 100) + (num2 % 100) >= 100`. When `max < 51` both remainders are below 51, so the condition can never hold and the `do…while` spins forever on the main thread. `MathModule.pickProblemType` offered `addition_carry` from level 3 regardless of the node's `max`. `sub_borrow` had the same unbounded-loop shape.
- **Follow-up (deferred out of this P0 PR):** `src/engines/MathModule.ts:76` (`'comparison'` falls through to plain addition because `startsWith('compare')` misses `'comparison'`) is NOT changed here — switching it exposes a pre-existing bug in `src/engines/bubble/strategies/MathStrategy.ts:168-171` (where `FALLBACK_PROBLEM` with `num2 === 1` flips back to `2 + 1 = 3`, breaking anti-repeat tests). Both will be fixed together in a dedicated follow-up PR. ✅ **Fixed in W1.6c** (`getFactoryForType` routes all `compar*` types to `ComparisonFactory`, and `FALLBACK_PROBLEM` now alternates `1+2` / `2+1`).
- **Fix:** for `max < 300` (W1.6a; was `< 200` in #363 — two 3-digit operands with a hundreds carry always sum to >= 300), `addition_carry` builds the pair directly (a guaranteed ones-column carry with `num1 + num2 <= max`, or plain addition when `max < 10`). The 3-digit path is bounded by `max` and capped at 50 tries, with a fallback of `155 + 167`. `sub_borrow` is capped at 50 tries (fallback `242`). `pickProblemType` now receives `params.max` and drops `addition_carry`/`sub_borrow`/`sub_zero` when `max < 100`. Level-3 `addition_simple` no longer gives `10 + 1` on `max: 10`. W1.6a also bounds `sub_zero` by `maxLimit`: `< 2` → floor `2 - 1`; `2..9` → plain subtraction labelled `'simple'`; `10..19` → `10 - n`; `20..109` → round ten minus a digit; `110..999` → zero tens digit.
- **Regression test:** `src/engines/__tests__/MathModule.nodeConfigs.test.ts` generates 2,000 problems for every untyped node at 0.8×, 1× and 1.2× max and runs direct `addition_carry` checks at `max` 5/10/12/20/50/500.
- **Unrelated:** the `unit-progression.spec.ts` `n1_10Selector` ReferenceError (cluster 7 of the 2026-09-10 run) was a separate test-code bug.

## 2026-12-27 — W1.3 motion & typography hardening (✅ merged in PR #365, 3fba3ef)

- **Reduced motion:** the app root in `src/App.tsx` is wrapped in Framer Motion `<MotionConfig reducedMotion="user">`, and `src/index.css` has a `@media (prefers-reduced-motion: reduce)` fallback that disables `.animate-ping`, `.animate-pulse`, `.animate-bounce` and `.animate-in` (Tailwind CSS animations that Framer Motion does not control). Exemption: `src/components/sensory/Bubble.tsx` wraps its subtree in `<MotionConfig reducedMotion="never">` (WCAG 2.3.3 essential motion) because the bubble rise `y: "110vh" -> "-20vh"` is the gameplay itself and must not skip straight off-screen under OS reduced-motion.
- **Bidi/typography tokens:** added the Tailwind v4 `@utility unicode-bidi-isolate` and the `--font-rubik` theme token in `src/index.css`.
- **Font weights:** `index.html` now loads Rubik weights `800` and `900` (previously 300/400/500/700), so heavy headings no longer fall back to synthesized bold.

## 2026-12-27 — W1.5a / W1.5b pause & game-over / memory audio (✅ merged in PR #376 `c544d6e` & PR #380 `4380be7`)

- **Pause freezes the engine:** `useGameEngine(config, behavior, callbacks?, isPaused = false)` takes an optional 4th arg. While paused it cancels the rAF loop and nothing ticks or spawns. On the first frame after a resume it only re-syncs `lastTimerTickRef`, `lastFrameTime` and `lastTargetSeenTime` to the current time, so a pause never docks a phantom Blitz second and never trips the stale-frame spawn-credit reset or the target-drought safety net. A `lastFrameTime` of `0` (engine mounted paused) is left as is, so the initial spawn burst still seeds. Covered by `src/engines/bubble/__tests__/useGameEngine.pause.test.ts`.
- **Wiring:** `BubbleGame` passes `isMenuOpen || isSettingsOpen` to `BubbleGameContainer` (new `isPaused` prop), which forwards it to `useGameEngine` **and to every `<Bubble>`**.
- **Bubbles freeze too (review F1.1):** each `<Bubble>` animates and detects off-screen on its own, outside the engine's rAF loop. With `isPaused` it now drives its rise through `useAnimationControls`: a pause stops the bubble in place, and a resume continues over the remaining duration (no restart of the full fall, no jump). While paused the `IntersectionObserver` is disconnected, so `onOffScreen` cannot fire; a new observer reports the position on resume. Clicks, pointer events and `animate-pulse` are also off while paused.
- **Pop/off-screen guards:** `handlePop` (returns `undefined`) and `handleOffScreen` in `useGameEngine` do nothing while paused, and `onPopWrapper` in `BubbleGameContainer` drops pops while paused.
- **Game-over audio:** on a loss, `BubbleGameContainer` now calls `soundManager.playGameOver()` instead of `playWrongSound()`. The unused `playWrong: playWrongSound` alias was removed.
- **MemoryDuelGame audio (`W1.5b`, PR #380 `4380be7`):** removed the stale-closure `setTimeout` in `handleFlipCard` and replaced it with two `useEffect`s keyed on `matchedCount` / `wrongPair` using destructured stable `playCorrect` / `playWrong` / `vibrate` callbacks so re-renders (`elapsedTime` ticks) never replay sounds.
- **Deferred:** `MathInvadersGame` pause/audio and its two-step exit are **W1.5c**.

## Active issues

- **`addition_carry` sum exceeds the distractor clamp** (⚠️ bug, F2.3): with no `max`, `ProblemFactory.ts` `addition_carry` draws both operands from `100..599`, so the sum can reach `1198` (`599 + 599`). `MathStrategy.ts:390` clamps distractors to `999` (now line ~392), so for answers above `999` the distractor values bunch up at `999` and the correct bubble stands out. **Passing `max: 999` is NOT the fix:** in `ProblemFactory`, `max` is an operand ceiling, not a cap on the sum, so passing it would give level-1 players problems like `412 + 287` and multiplication up to `998 × 998`. **Fix direction:** cap the `addition_carry` default sum at `999` inside the factory, or make the distractor clamp follow the answer.

- **Bubble spawn playability** (⚠️ active concern): 94% node-start → node-complete drop-off, 23% of node starters never answer a question (GA4 data, 2026-08-08). Variant-aware spawn-X clamp landed (ADR 2026-08-bubble-spawn-x-overflow-clamp). Real kid playtesting still needed. See [[domain/bubble-spawn-design]] and [[domain/analytics]].

- **Cross-instance mute state (`W1.7b` follow-up):** `useSoundManager` still uses per-instance `useState` for `isMuted` (`src/hooks/useSoundManager.ts:168-179`), so muting from one hook call site does not propagate to another mounted instance. Repro preserved in `src/__tests__/zz-repro-mute.test.ts` (ported from the deleted legacy hooks in PR #377).

- **E2E suite failures** (⚠️ testing): Aug 20 run — 53 passed / 40 failed / 1 skipped / 5 did not run (99 total, 58.4 min against deployed Firebase site). Root causes:
  1. **Generic timeout (30 tests)** — 120s Playwright timeout too short for deployed site latency (fix card: increase to 180s — partially applied)
  2. **waitForSagaMap timeout (3 tests)** — local helpers reference arcade-button without opening hamburger menu first (fix card: helpers updated with `openMenu`)
  3. **GameOrchestrator not found (2 tests)** — mode switch via GameOrchestrator fails on deployed site
  4. **Node locked (2 tests)** — `setupFreshProfileWithPracticeAccess` doesn't unlock target nodes
  5. **ERR_CONNECTION_REFUSED (1 test)** — invaders spec targets localhost:5173 instead of deployed site
  6. **Star tier assertion (1 test)** — perfect-run star calculation mismatch (fix card: strip Unicode directional marks)
  **Status:** fix cards created on workboard, some partially applied. **Next step:** re-run full suite to verify.

- **Lesson coverage** (📏 gap): 20 lesson files exist in `src/lessons/` (plus the `index.ts` registry; up from 1). Curriculum covers Gr 1–6 (ages 5–11) with many more LESSON-type nodes. Nodes without dedicated lesson content fall back to the default lesson (`INTRO_PLACEHOLDER_LESSON` via `getLessonForNode`).

- **GA4 custom dimensions untested** (📊 analytics): event params (`profile_id`, `node_id`, `equation`, `response_time_ms`, `age_group`) exist in code but not registered in GA4 Admin or tested as custom dimensions via Data API. See [[domain/analytics]].

- **Difficulty rebalancer parked** (⏸️ parked): removed from main (commit `d1b2f79`). GA4 data pipeline needs fix before reactivation. See [[decisions/2026-08-park-difficulty-rebalancer]].

## E2E Suite Results (2026-08-20)

- **Full run**: 99 tests, 58.4 minutes, against deployed Firebase site
- **Results**: 53 passed, 40 failed, 1 skipped, 5 did not run
- **Clean specs** (zero failures): arcade-mode-selector, bubble-bugfixes, bubble-game, learning-hints, new-lessons-star-space, pet-screen, play-again-loop, profile-creation-smoke, unit-progression, wrong-answer-feedback
- **New specs added (Aug 24)**: badge-unlocks, daily-quests-streaks, dashboard-visualization, fusion-arcade, powerups-frenzy, story-scenes
- **CI workflow**: `.github/workflows/e2e.yml` added
- **Config**: timeout 180s (up from 120s), removed local setTimeout overrides, helpers use `waitForSelector` instead of fixed 5s mascot waits

## Resolved (kept for reference)

- ~~**Zen-mode stale-bubble validation**~~ — ✅ fixed (commit `0deaef6`, snapshot target per pop). See [[decisions/2026-08-zen-answer-race]].
- ~~**Anti-repeat duplicate-slip**~~ — ✅ fixed (ADR 2026-08-zen-answer-race, commit `be4af87`).
- ~~**Bubble viewport overflow**~~ — ✅ fixed (2026-08-23, ADR 2026-08-bubble-spawn-x-overflow-clamp, variant-aware spawn-X clamp in `worldConfig.ts`). 14 of 18 variant × viewport combinations overflowed; surfaced as ~1-in-3 e2e flake.
- ~~**Star rewards hardcoded to 3**~~ — ✅ fixed (ADR 2026-08-dynamic-star-tiers, commit `a3e664c`).
- ~~**WorldMap dead code**~~ — ✅ resolved (world-config consolidation, commit `45304c4`).
- ~~**LESSON node dead code**~~ — ✅ fixed in `54079a1` (on `main`) and verified live in `src/components/GameOrchestrator.tsx`: `effectiveMode` returns `'LESSON'` when `node?.type === 'LESSON'`, a `useEffect` sets `isLessonOpen` to `true` for node-driven LESSON mode, and the `effectiveMode === 'LESSON'` branch renders `LessonModal` via `getLessonForNode(node?.id)` (unregistered nodes fall back to the default lesson). Covered by `src/components/__tests__/GameOrchestrator.lesson.test.tsx`. The fix landed 2026-08-11, so the `lesson-node-completion` failure in the 2026-09-10 run (cluster 5) is a separate e2e problem, not this dead code.
- ~~**Sound handling incomplete**~~ — ✅ resolved in **W1.7** (PR #377 `e5b7e0f`): all 4 game components (`PracticeMode`, `BubbleGameContainer`, `MathInvadersGame`, `MemoryDuelGame`) use `useSoundManager({ soundGardenEnabled })`, and dead legacy hooks `useSound.ts` / `useMusicalSound.ts` + their legacy tests were removed. `src/__tests__/zz-repro-mute.test.ts` was preserved and ported to `useSoundManager` for the cross-instance mute follow-up (`W1.7b`).
- ~~**Chunk size warning**~~ — ✅ resolved for entry chunk in **W1.8** (PR #378 `1e3aad9`): `manualChunks` + lazy secondary routes dropped entry `index` to `238.74 kB` (`70.83 kB` gzip) and split `vendor-firebase-analytics` (`10.09 kB`) separately from `vendor-firebase` (`31.30 kB`). `PrepScreen <= 300 kB` (currently `326.22 kB` + `prep-reading` `921.82 kB`) is tracked as **W1.8b** in [[roadmap/backlog]].

## How to log new issues
Create a dated note in `roadmap/known-issues.md` or link from [[INDEX]]. Keep entries factual with a "status" field.
## E2E regression run — 2026-09-10 (local dev, mobile-chrome)

**Result:** 131 passed / 38 failed / 1 flaky / 17 skipped (187 total, 22.5 min, local dev server, 3 workers, retries=1).
Full JSON report: `/tmp/e2e-report.json`. Failure clusters:

1. **Parent-zone access broken in tests (13 failures)** — `dashboard-visualization.spec.ts` (8), `parent-dashboard.spec.ts` (3), `parent-zone-redesign.spec.ts` (2+): page snapshot shows the **SagaMap with Daily Challenge card** instead of the parent dashboard. Locator `[data-testid="parent-access"]` exists in `ProfileSelector.tsx:66,97` but the page never reaches ProfileSelector — the parent-gate/dashboard entry flow changed. `parent-dashboard.spec.ts:9` also asserts `dir="rtl"` and gets non-rtl → wrong page entirely, not an RTL bug. `parent-zone-redesign` clicks time out waiting for logout button — also wrong page.
2. **Mode selector entry broken (4 failures)** — `invaders.spec.ts`, `arcade-game-over.spec.ts` (INVADERS), `memory-duel.spec.ts`: `selectPracticeMode` waits for `mode-card-INVADERS/MEMORY` after `setupFreshProfileWithPracticeAccess`, but snapshot shows saga map — the spec never opens the hamburger menu / navigates to the mode-selector page (`selectArcadeMode` does this, `selectPracticeMode` assumes the page is already there). Same root pattern as cluster 1.
3. **Fusion arcade streak/HUD (7 failures)** — `fusion-arcade.spec.ts`: `fusion-hud` locator or multiplier `×` text never appears → fusion HUD not rendered or testid changed.
4. **Arcade gameplay regressions (5 failures)** — `spawn-overhaul-smoke` (targets < 7 in 6s), `powerups-frenzy` (super-tier match, combo-break click timeout), `daily-challenge` (completion toast), `arcade-game-over`/`invaders` (mode-card entry — cluster 2).
5. **Lesson/story nodes (5 failures)** — `lesson-node-completion` (`not.toContain` hit — NOT the LESSON dead-code issue, which was fixed in `54079a1` on 2026-08-11; root cause not yet triaged), `story-scenes` (0 lesson-item/target elements, dialog text mismatch, drag-step click timeout).
6. **Parent games (3 failures)** — `parent-games.spec.ts`: Sudoku attribute, EOTD submit disabled, Blitz feedback falsy.
7. **Test-code bug (1 failure)** — `unit-progression.spec.ts`: `ReferenceError: n1_10Selector is not defined` — spec references an undefined variable.
8. **Flaky (1)** — `wrong-answer-feedback.spec.ts` passed on retry.

**Working-tree note:** `e2e/helpers.ts` and `e2e/language-toggle.spec.ts` have uncommitted deletions (openMenu/waitForSagaMap removed from an earlier export block; duplicates still exist at lines 45/524, so no import errors). Unrelated to the failures above.
**Next step:** fix cluster 1+2 (parent-zone + mode-selector entry flow) — likely one root cause in navigation/test setup.

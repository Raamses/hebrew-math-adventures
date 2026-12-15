---
type: roadmap
project: hebrew-math-adventures
updated: 2026-12-14
status: merged-to-main
tags: [roadmap, current, work]
---

# Current Work

## Branch
- `fix/saga-node-star-tier` — **MERGED to main** (commit `0aeaddf`, Aug 24). Build passing, 1547/1547 unit tests across 71 files, tsc --noEmit clean.
- **Deploy to Firebase** — not yet deployed (awaiting Ram's go).

## Recently landed (on main)
- `d3e1437` — fix(equation): a loss breaks the daily streak (Nerdle semantics)
- `0aeaddf` — docs: merge artifact for fix/saga-node-star-tier → main
- `7840dc3` — fix(test): apply rotateToNewTarget pattern to zenStateReset.test.ts
- `8ea214d` — feat: badge collection improvements, bubble/cinematic tweaks, i18n fixes
- `d63896c` — test: e2e suite improvements — 6 new specs, helpers fix, CI workflow
- `6959c71` — feat: parent economy + competitive features (Phase 6)
- `1a692ba` — feat: parent zone redesign, arcade i18n fix, parent games, arcade mode selector, 14 new lessons
- `97acab6` — fix: bubble game bugs — Pop N i18n, boss bubble unkillable, memoized SensoryProblem
- `e4f0f9f` — fix: wire up 15 new lessons, repair ParentBlitz/hub tests, de-flake bubble test
- `a262011` — fix(bubble): variant-aware spawn-X clamp + correct overflow assertions

## Gifted-prep Stage-A blitz (2026-11-15 → 11-17, hand-built, target Stage A ~30.11)
- PR order: main-red e2e fix → scaffold → arithmetic → reading + language (Ram reviews content) → learning mode + mock. ADR [[decisions/2026-11-gifted-prep-stage-a]].
- Push to 30.11 (Ram 2026-11-16): G7.1 progress model + G7.3 adaptive practice (#295), C2 figural analogies (#294), G7.2 parent progress view in the parent zone (per-type accuracy + median time, 3 weakest types, last 20 mistakes with the correct answer).

## Gifted-prep Stage-B track (2026-12-05 → target 2027-02-28)
- ADR [[decisions/2026-12-gifted-prep-stage-b]], accepted by Ram 2026-12-14 (§5 amended: balanced 2×2 option set key / A′ / B′ / A′B′).
- Merged on `main`: B0 ADR (#335), C3p verbal analogies round 1 va-001..024 (#336), B1 verbal / quant / figural sections + Stage-B hub (#337), B6a read-aloud state + button (#338), B2 figural matrices v2 + oracle + 10k seed sweep (#339), nightly E2E fix for `unit-progression.spec.ts` (SeriesView `missingIndex` 0, #340), B5a Stage-B mock core (`MOCK_PLAN_B`, `MockSectionB`, `prep.mockB.*`, #341), B3 figural series v2 + independent oracle + 10k sweep (`figureSeries2.ts`, `figureSeriesOracle.ts`; `figural` now ships 3 series + 3 matrices + 1 odd + 1 analogy, #342).
- In flight:
  - **B4** quant number series v2 (`feat/hma-sb-b4-quant-series-v2`): `engine/numberSeries.ts` `numberSeriesV2Item` (d1 constant step 0–100; d2 interleaved two series, 7 shown terms, 0–100; d3 interleaved with bigger and mostly opposite steps, 0–200), new `PrepStem.series` drawn by `ItemStem`'s RTL chip row (each term an LTR isolate, ADR §4), both `buildQuant` series slots switched from v1 `sequenceItem`, repetition guard (`itemNumbers`, `stemKey`) reads `stem.series`. Brute-force oracle (constStep / altTwoStep / secondDiff / interleaved) over 3,000 seeds × 3 difficulties in `numberSeries.test.tsx`. Stage-A `math-sequence` (`mathPatterns.ts`) unchanged.
  - **B5b** Stage-B mock end report (`MockResultsB.tsx`) and wiring, on top of B5a (#341).
  - B4 review fixes: `mistakeDetails.ts` (`questionText`) and `ReadAloudButton` (`buildReadAloudText`) now read `stem.series`, so the parent mistake view and read-aloud carry the numbers (read-aloud says "כמה" for "?"). Stem copy comes from `fillPair(stemPair('sequenceNext'))`. The `mathOracles` math-sequence oracle skips items with `stem.series` (returns `null`). Series chips use responsive `cn()` sizing (`min-w-[34px]` below `sm`, `sm:min-w-[44px]` from `sm` up) and wrap with no horizontal overflow on 375px.
  - Follow-up card **B4b** (queued): d1/d2/d3 distractor balance (no shown-term distractors, no key ± 1 pair, balanced key rank), a non-throwing fallback for the `interleaved` redraw loop, and the `?` chip `sr-only` accessibility swap.

## Active Plan
- [[plans/game-ideation-2026-08-23]] — comprehensive feature plan from ideation session (P0/P1/P2 priorities)
- Monetization parked → see [[backlog/monetization-and-growth]]

## In flight / next
- **Deploy to Firebase** — main is ready, awaiting Ram's go.
- **SDLC pipeline**: world-config chain complete ✅. Sound-handling: PracticeMode migrated ✅, 3 components remain. Star-rewards: done ✅. E2e-coverage: 6 new specs added, fix cards in progress.
- **Challenge clutter reduction** (`CHALLENGE_CLUTTER_PLAN.md`).
- **PracticeMode design review follow-ups** (`DESIGN_REVIEW_PRACTICEMODE.md`).
- **LESSON node dead code fix** — GameOrchestrator `effectiveMode` never returns `'LESSON'`. See [[known-issues]].
- **Chunk size optimization** — add `manualChunks` to `vite.config.ts` to split 910 kB bundle. See [[backlog]].

## E2E test status (as of Aug 24)
- 32 spec files total (10 modified + 6 new + 16 existing)
- Playwright config: timeout 180s, removed local setTimeout overrides
- Helpers: waitForSelector instead of fixed 5s mascot waits
- GitHub Actions CI workflow added (.github/workflows/e2e.yml)
- Aug 20 full run: 53 passed / 40 failed / 1 skipped / 5 did not run — fix cards created, some partially applied

## Completed (since Aug 8)
- ✅ Merge `fix/saga-node-star-tier` to main (commit `0aeaddf`)
- ✅ Close 9 stale Bolt/Sentinel PRs (branches deleted)
- ✅ Zen-mode stale-bubble fix (commit `0deaef6`)
- ✅ Anti-repeat duplicate-slip (commit `be4af87`)
- ✅ Bubble viewport overflow (variant-aware spawn-X clamp, ADR 2026-08-bubble-spawn-x-overflow-clamp)
- ✅ World-config consolidation (commit `45304c4`)
- ✅ Dynamic star rewards (ADR 2026-08-dynamic-star-tiers, commit `a3e664c`)
- ✅ Parent economy + arcade revamp (Phase 6)
- ✅ 15 new lessons wired up (21 lesson files total)
- ✅ Update known-issues.md and backlog.md to reflect current state

## Next steps
- **Deploy to Firebase** (awaiting Ram's go)
- **Fix LESSON node dead code** in GameOrchestrator
- **Add manualChunks to vite.config.ts** for bundle splitting
- **Re-run full e2e suite** to verify fix cards resolved failures
- **Migrate remaining sound calls** in BubbleGameContainer/MathInvadersGame/MemoryDuelGame
- **Register GA4 custom dimensions** in GA4 Admin and test via Data API
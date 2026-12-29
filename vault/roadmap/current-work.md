---
type: roadmap
project: hebrew-math-adventures
updated: 2026-12-29
status: live
tags: [roadmap, current, work]
---

# Current Work

## Branch
- `main` @ `6781008` is **LIVE** at https://hebrew-math-adventures-2025.web.app (includes Stage B, Wave 1 `W1.1`–`W1.10`, and Unified Parent Analytics `PA-0`–`PA-3`).
- `fix/saga-node-star-tier` — merged earlier (commit `0aeaddf`, Aug 24).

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

## Gifted-prep Stage-B track (2026-12-05 → target 2027-02-28) — ✅ LIVE
- ADR [[decisions/2026-12-gifted-prep-stage-b]], accepted by Ram 2026-12-14 (§5 amended: balanced 2×2 option set key / A′ / B′ / A′B′).
- **Status: LIVE**, ~10 weeks ahead of `2027-02-28`. URL: https://hebrew-math-adventures-2025.web.app (Stage B first shipped on release commit `85910432`, deploy-go by Ram, 2026-12-21; `main` has since advanced to `6781008`).
- Merged code and polish PRs: B0–B8 (#335, #337–#339, #341–#345, #347–#350), nightly E2E fix (#340), polish and a11y (#351, #355), Q2/Q3 records and Q3 bundle waiver (#357 `052d6332`), figural visual polish (#358 `e1632838`: period-2 series, uniform marks base, bright yellow outlines, RTL arrows; #359 `85910432`: r=4.2 frame dots in a 40×40 overflow-visible viewBox).
- Merged content PRs (all original, Dicta-checked, Ram-approved, promoted in C8 #356 `8b94285f`): 154 reading passages / 646 Qs (incl. R6 #346), 120 language items (R3 #354), 60 verbal analogies (R1 #336, R2 #353, Fix-R1 `9fea4d3b` #357), 30 verbal odd-one-out items (C4 #352).
- Verification on `85910432`:
  - Deploy to Firebase (`50835251035`) SUCCESS.
  - Deployed-site E2E smoke (`50835251174`) and full regression (`50840095363`) SUCCESS.
  - Scheduled runs Dec 22–24 (`51013262546`, `51288257571`, `51547092042`) SUCCESS.
  - 2-engine E2E (`50836816531`) and Dec 24 scheduled nightly (`51535761745`) SUCCESS.
  - 3-night consecutive scheduled nightly burn-in tracked on card `1e0615a9` (Dec 22–23 failed only on unrelated core-game `unit-progression.spec.ts`).
- Build detail (B0–B8 PRs): B0 ADR (#335), C3p verbal analogies round 1 va-001..024 (#336), B1 verbal / quant / figural sections + Stage-B hub (#337), B6a read-aloud state + button (#338), B2 figural matrices v2 + oracle + 10k seed sweep (#339), nightly E2E fix for `unit-progression.spec.ts` (SeriesView `missingIndex` 0, #340), B5a Stage-B mock core (`MOCK_PLAN_B`, `MockSectionB`, `prep.mockB.*`, #341), B3 figural series v2 + independent oracle + 10k sweep (`figureSeries2.ts`, `figureSeriesOracle.ts`; `figural` now ships 3 series + 3 matrices + 1 odd + 1 analogy, #342), B4 quant number series v2 (#343): `engine/numberSeries.ts` `numberSeriesV2Item` (d1 constant step 0–100; d2 interleaved two series, 7 shown terms, 0–100; d3 interleaved with bigger and mostly opposite steps, 0–200), `PrepStem.series` drawn by `ItemStem`'s RTL chip row (each term an LTR isolate, ADR §4), both `buildQuant` series slots on v2, repetition guard / mistake view / read-aloud read `stem.series`, brute-force rule oracle over 3,000 seeds × 3 difficulties; B5b Stage-B mock wiring and Q1 E2E (#344); B6b read-aloud toggle and button wired into PrepHub, LearnSession, MockSection and MockSectionB (#345); C1p reading round 6 (rc-141..160) promoted with rounds 1–5, `rc-055-q1` reworded (#346); B4b balanced d1–d3 number-series distractors, the `interleaved()` redraw loop capped at 500 draws, and the series `?` chip read as `sr-only` "סימן שאלה" (#347; `PyramidView` follow-up is card `b7574e4e`); B7a strategy mini-lessons sheet in PrepHub (`StrategyCards`, he/en, #348).
- Also merged:
  - **B7b** (#349, first-mock strategy gate): `strategySeen?` in `types.ts` / `storage.ts` / `PrepProgressContext.tsx`, `MockRoute.tsx` shows `StrategyCards` before the first Stage-B mock.
  - **B8** (#350, card `7930e6b5`): the parent panel groups type rows by section with `derivePrepSectionGroups` (`engine/progress.ts`): a Stage-A group (`prep.parent.stageAGroup`), then one group for each Stage-B section that has attempts (headings reuse `prep.sections.*`). The 3 weakest types and the recent mistakes still cover all sections. New `engine/adaptiveB.ts` (`buildAdaptiveB`): the section's own builder draws a pool of 3× the session size. Each type in the pool gets 1 item, then the remaining slots go by a weighted draw (weight 1 + weakness). Weakness is read from that section's attempts only. Quant skills are grouped into series / arithmetic / word / picture / number-sense / reasoning. `verbal` drops seen bank ids while at least 12 unseen items are left. `LearnRoute.tsx` sends `verbal` / `quant` / `figural` to `buildAdaptiveB`. Math still uses `buildAdaptiveMath`, and `adaptive.ts` is untouched.

## Active Plan
- [[plans/game-ideation-2026-08-23]] — comprehensive feature plan from ideation session (P0/P1/P2 priorities)
- Monetization parked → see [[backlog/monetization-and-growth]]

## In flight / next
- **Stage-B 3-night burn-in (card `1e0615a9`):** ✅ **3/3 COMPLETE** — see DONE WHEN evidence table below.
- **Wave 1 follow-ups (optional before Wave 2):** `W1.1b` (day-streak displays), `W1.2b` (`game.levelShort` + `e2e/bubble-bugfixes.spec.ts:202`), `W1.5c` (`MathInvadersGame` pause/audio + two-step exit), `W1.7b` (shared mute state in `useSoundManager`), `W1.8b` (`PrepScreen <= 300 kB` + async `reading.json`).
- **Challenge clutter reduction** (`CHALLENGE_CLUTTER_PLAN.md`).
- **PracticeMode design review follow-ups** (`DESIGN_REVIEW_PRACTICEMODE.md`).

## Stage-B Close-Out — DONE WHEN Evidence Table (2026-12-29)
Three consecutive green scheduled `e2e-nightly.yml` runs on `main` after `6c719c63` (card `1e0615a9` closed):

| # | Date (UTC) | Run ID | `headSha` | Result | URL |
|---|---|---|---|---|---|
| 1 | 2026-12-27 | `52073513041` | `6c719c63` | `success` (`07:12:39Z` → `07:23:02Z`) | https://github.com/Raamses/hebrew-math-adventures/actions/runs/52073513041 |
| 2 | 2026-12-28 | `52253300654` | `5dec974f` | `success` (`08:05:06Z` → `08:33:54Z`) | https://github.com/Raamses/hebrew-math-adventures/actions/runs/52253300654 |
| 3 | 2026-12-29 | `52480442194` | `67810084` | `success` (`08:19:24Z` → `08:30:33Z`) | https://github.com/Raamses/hebrew-math-adventures/actions/runs/52480442194 |

Note: Dec 25–26 scheduled runs (`51748963422`, `51914243000`) failed on `d0aa611c` prior to the `6c719c63` fix; the 3-night streak ran cleanly across Dec 27, Dec 28, and Dec 29.

## Unified Parent Analytics (`PA-0`–`PA-3` / `W2.7`) — ✅ ALL MERGED & LIVE (2026-12-28, `main` @ `6781008`)
- `PA-0` — Optional `mode?: 'learn' | 'mock'` on `PrepAttempt` keeping `PREP_SCHEMA_VERSION = 1` (PR #383 `80aa940`)
- `PA-1` — Mock exam cards + mode-filtered training sessions in `PrepHistorySection` (PR #384 `23875a9`, deploy `52287984217`)
- `PA-2` — Math Adventures `SessionHistoryList` under `SkillBreakdown`, wired to `selectedProfile` in Tab 2, with `SKILL_KEY_MAP` + `parent.history.focuses.*` labels and `?? 0` guards (PR #385 `b34b5e4`, deploy `52294826875`)
- `PA-3` / `W2.7` — Unified Tab 2 switcher (`חשבון` / `אקדמיית החשיבה`) + localized WhatsApp-ready weekly summary copy (`src/lib/weeklySummary.ts`) with selectable `<textarea>` clipboard fallback (PR #386 `6781008`, deploy `52303589532`)

## Wave 1 Continuous Improvement — ✅ ALL MERGED (2026-12-27, `main` @ `1e3aad9`)
- `W1.1` — Kind streaks & real coins (PR #369 `4060320`)
- `W1.2a` / `W1.2c` — Hebrew-clean HUD & summary + `+N 🪙` coins card incl. daily bonus (PR #374 `17cbc5a`, PR #375 `90ae7ef`)
- `W1.3` — Motion-safe (`<MotionConfig reducedMotion="user">`) + `unicode-bidi-isolate` + Rubik 800/900 (PR #365 `3fba3ef`)
- `W1.4` — Logical RTL classes + accessible SagaMap + 44px shop buttons (PR #368 `2c30ce5`)
- `W1.5a` / `W1.5b` — Pause freezes Blitz/rAF + `<Bubble>` + `playGameOver`; `MemoryDuelGame` audio effects (PR #376 `c544d6e`, PR #380 `4380be7`)
- `W1.6a` / `W1.6b` / `W1.6c` — `SUBTRACTION_ZERO` bound, `supportedTypes` whitelist, `compar*` routing + `MathStrategy` fallback (PR #367 `d17db6e`, PR #370 `3a290ac`, PR #371 `694d764`)
- `W1.7` — Dead `useSound` / `useMusicalSound` hooks removed; `zz-repro-mute.test.ts` ported to `useSoundManager` (PR #377 `e5b7e0f`)
- `W1.8` (`t2`) — Bundle splitting (`index` `238.74 kB`, `vendor-firebase-analytics` `10.09 kB`, lazy secondary views) (PR #378 `1e3aad9`)
- `W1.9` (`t0`) — Vault truth sync (PR #372 `927386e`)
- `W1.10` (`t2`) — Opt-in parent analytics consent gate + `PRIVACY.md` (PR #379 `380dd5f`)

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
- ✅ 15 new lessons wired up (20 lesson files + index.ts registry)
- ✅ Update known-issues.md and backlog.md to reflect current state

## Next steps
- **Stage-B burn-in:** ✅ complete (`3/3`, card `1e0615a9` closed 2026-12-29).
- **Wave 2** (see [[plans/2026-12-27-hma-evolution-goal]])
- **Re-run full e2e suite** to verify fix cards resolved historical Aug/Sep failures
- **Register GA4 custom dimensions** in GA4 Admin and test via Data API (note: GA4 is opt-in / off by default since `W1.10` #379)

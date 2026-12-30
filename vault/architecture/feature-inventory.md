---
type: architecture
project: hebrew-math-adventures
updated: 2026-12-28
tags: [architecture, features, inventory, status]
---

# Feature Inventory & Status

Source: `docs/plans/PRODUCT_OVERVIEW.md` (canonical audit). Status: ✅ works / ⚠️ partial / ❌ broken.

| Feature | Status | Notes |
|---|---|---|
| Multi-Profile Management | ✅ | Up to 10 profiles, ages 4–12, avatars, mascots. localStorage `hebrew-math-profiles` |
| Parent Gate & Security | ✅ | Dynamic addition challenge via `crypto.getRandomValues()` |
| Parent Dashboard | ✅ | Profile table, edit modal, reset data |
| Saga Map Progression | ✅ | Units 1–5, node types PRACTICE/SENSORY/LESSON/CHALLENGE, stars, locks |
| Dynamic Star Rewards (Tier) | ✅ | `src/lib/stars.ts` — Pass/Good/Perfect → 1/2/3 across all node types (was hardcoded 3 for lessons)
| Legacy Zone Map | ⚠️ | `WorldMap.tsx` exists but unlinked — `App.tsx` routes via SagaMap only |
| Adaptive Math Engine | ✅ | MathModule + ProblemFactory + GameDirector (rescue/challenge) |
| Adaptive Difficulty | ✅ | Rescue 0.8×, Challenge 1.2×, type simplification |
| Practice Session & Modes | ✅ | Standard, Time Attack (60s), Survival (3 lives), combo multipliers |
| Math Card & Custom Input | ✅ | Vertical/horizontal arithmetic, series, comparison, custom numpad |
| Visual Animated Hints | ✅ | Borrowing, carrying, multiplication grid, division grouping |
| Sensory Mode (Bubble Pop) | ✅ | rAF loop, frenzy ≥5 combo, catch-up spawning, particles |
| Interactive Story Lessons | ✅ | Engine works + performance-tier star rewards; `GameOrchestrator.tsx` routes LESSON nodes to `LessonModal` (fixed in `54079a1`); 20 lesson files in `src/lessons/` |
| Mascot System | ✅ | Owl/Bear/Ant/Lion, emotion states, SVG |
| Theme Customization | ✅ | Default/Forest/Space/Candy, unlock by stars |
| Audio Synthesizer | ✅ | Web Audio API, no external files |
| Analytics & Telemetry | ✅ | Firebase Analytics (GA4 property 519138010). 16 typed events: lifecycle, progression, performance, engagement. Env-safe fallback to console. See [[domain/analytics]]. |
| Internationalization | ✅ | Hebrew RTL primary + English LTR, i18next |

## W1.1 — Kind streaks & real coins (2026-12)
- **Kind streaks:** `BadgeCollection` reads the calendar `useQuest().dailyStreak` (never wiped by a mistake) instead of `profile.streak`. `PracticeMode` deliberately **retains** `resetStreak()` on a wrong answer: `profile.streak` stays a per-combo consecutive-correct counter that `GameDirector` and `FrenzyOverlay` depend on. Decoupling `PracticeHeader` / `CelebrationTray` from `profile.streak` is deferred to **W1.1b**.
- **Real coins:** `ProfileContext.addCoins` ignores non-finite / `<= 0` amounts, floors fractions, and uses functional state updaters so several same-tick calls accumulate (no stale `profile.coins` closure). `QuestContext.completeDailyChallenge` routes its reward through `addCoins` (its `updateProfile` call carries only `dailyStamps` / `lastDailyDate`). `PracticeMode` awards 1 coin per correct answer on Standard completion and Time Attack / Survival game-over. `SessionSummary` now displays the `+N 🪙` card (`data-testid="summary-coins"`, **W1.2c**), fed by `PracticeMode` via `coinsEarned` = practice coins + any daily-challenge bonus earned during that session (including bonuses completed mid-session); the card is hidden when the amount is 0.
- **Daily quests:** `QuestPanel` surfaces `todayQuests` as a compact checklist (progress + 44px claim button / ✓ when claimed), reusing the `quest.*` i18n keys. `QuestContext` clamps stored quest progress at `q.target` in both the debounced flush and the unmount flush.

## PA-0–PA-3 / W2.7 — Unified Parent Analytics (2026-12)
- **PA-0 (#383):** optional `mode?: 'learn' | 'mock'` on `PrepAttempt`; `PREP_SCHEMA_VERSION` stays `1`, so no v1 progress log is wiped.
- **PA-1 (#384):** `PrepHistorySection` shows mock cards and mode-filtered training sessions (`derivePrepTrainingSessions` keeps only `a.mode !== 'mock'`).
  - **PA-1 F1.3:** `derivePrepTypeProgress` and `recentPrepMistakes` intentionally stay **all-attempts (mock + training)** so parents can review mock mistakes and total skill exposure, while `derivePrepTrainingSessions` excludes `mode === 'mock'` so mocks are never duplicated as training rows.
  - **PA-1 F1.4:** legacy pre-PA-0 untagged attempts (`mode === undefined`) remain visible in training sessions; no retroactive backfill is planned.
- **PA-2 (#385):** `SessionHistoryList` renders under `SkillBreakdown`, fed by `selectedProfile.sessionHistory` in `ParentDashboard` Tab 2, with `SKILL_KEY_MAP` + `parent.history.focuses.*` labels and `?? 0` guards.
- **PA-3 (W2.7):** Tab 2 gets a unified switcher (`חשבון` / `אקדמיית החשיבה`, `parent.analytics.*`) shown when the child has `giftedPrepEnabled` or stored prep data; the Prep side renders the real `PrepProgressPanel`. `src/lib/weeklySummary.ts` `buildWeeklyParentSummary` builds a WhatsApp-ready 7-day summary, fully i18n'd via an injected `t` (Math sessions/minutes, overall strongest/weakest Math skill, latest mock, up to 2 weakest prep types) behind the `copy-weekly-summary-btn` button; if the clipboard is unavailable it shows a selectable read-only fallback textarea (`weekly-summary-fallback`). Note: the summary currently surfaces **1 Math focus + up to 2 Prep weak types** (so a Math-only child gets 1 practice item rather than 3), and the strength line is lifetime ("overall"), not week-scoped. `PrepParentProgress` in `ProfileManager` is unchanged.

## W2.6 — Shared coins in Prep + calm copy (2026-12)
- **Shared coins:** `PrepCoinsReward` (`giftedPrep/components/PrepCoinsReward.tsx`) is shared by `PrepSummary` (Learn + Stage-A mock) and `MockResultsB` (Stage-B mock). It reuses `awardSessionCoins` from `PracticeMode` through `ProfileContext.addCoins`, resolved by the non-exported `useOptionalProfileContext` (try/catch, so it is a safe no-op outside `ProfileProvider`). Awarding is ref-guarded once per mount and requires an active `profile`, so a missing profile never burns the guard. No schema change. When `correct > 0` it shows a calm `+N 🪙` card (`data-testid="prep-summary-coins"`, label `shop.coins`); nothing is shown or awarded at 0.
- **Calm copy:** all kid-facing test/exam framing is softened in he + en: `prep.hub` (`mock`, `mockHint` count-free, `hebrewOnly`, `stageB`), `prep.mock` (`introTitle`, `intro`, `noBack`) and `prep.mockB` (`hubButton`, `introTitle`, `resultsTitle`, `again`) now say "full challenge" / "אתגר מלא". Parent-facing `prep.toggle` and `prep.history`/`prep.parent` keep their wording. `prepSummaryCoins.test.tsx` scans the kid-facing subtrees (`tile`, `hub`, `sections`, `readAloud`, `player`, `summary`, `mock`, `mockB`, `strategy`) for `מבחן`, `מחוננ`, `\bexam\b`, `\bgifted\b`.

## Known gaps / partials to watch
- **Lessons**: 20 lesson files exist in `src/lessons/`; LESSON nodes without a registered lesson fall back to the default lesson (`getLessonForNode`). The old "LESSON dead code" warning is closed (`54079a1`); see [[roadmap/known-issues]].
- **Bubble spawn playability**: see [[domain/bubble-spawn-design]] — GA4 data shows 94% node-start → node-complete drop-off (2026-08-08).
- **GA4 custom dimensions**: event params exist in code but not yet registered/tested as queryable GA4 dimensions. See [[domain/analytics]].

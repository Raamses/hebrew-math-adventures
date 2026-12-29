---
type: plan
project: hebrew-math-adventures
status: active
updated: 2026-12-29
tags: [plan, goal, roadmap, evolution, cloud]
---

# HMA — Stage-B Close-Out & Continuous Evolution GOAL (2026-12-27)

**Repo:** `Raamses/hebrew-math-adventures` (`main` @ `6c719c63`)  
**Live site:** https://hebrew-math-adventures-2025.web.app  
**Exam anchor:** Stage-B national exam is **March–April 2027** — from Week 9 onward, gifted-prep accepts **`t0`-only** changes to protect stability.

This document is self-contained so it can drive continuous development inside a **cloud workspace (Antigravity Remote Project)** without relying on any local machine.

---

## Part 1 — Stage-B Final Close-Out (`DONE WHEN`)

Every Stage-B code, content, polish, and P0 stability fix (`PR #335`–`#363`) is already merged and live. Close-out is **DONE WHEN** every item below is true with linked evidence:

- [x] Stage-B code & content live (`#335`–`#361`, `main` @ `d0aa611c`), `vault/INDEX.md` synced (`#362` `274e70fa`).
- [x] P0 `addition_carry` infinite loop fixed (`#363` `6c719c63`; fixes `n1_9`/`n1_10`/`n2_9`/`n2_10` tab freezes and all 5 Dec 22–26 nightly E2E failures).
- [x] Full deployed-site E2E regression green (`50840095363`) and 6/6 scheduled deployed-site checks green (Dec 21–26).
- [x] Full 2-engine E2E green on `6c719c63`: `workflow_dispatch` `52020750689` + scheduled nightly `52073513041` (`2026-12-27`, **1/3** consecutive).
- [x] **3 consecutive green scheduled `e2e-nightly.yml` runs** on `main` after `6c719c63` (**3/3** complete: `2026-12-27` `52073513041`, `2026-12-28` `52253300654`, `2026-12-29` `52480442194`).
- [x] Final DONE WHEN evidence table appended to `vault/roadmap/current-work.md` (and ADR §10 Q4) and Stage-B close-out complete (card `1e0615a9`).

---

## Part 2 — Continuous Improvement Roadmap (4-Agent Game Council, 2026-12-26)

Every PR must stay `<= 6` files, `< 200` lines per modified source file, LF endings, zero new `any`, lint + `tsc -b` + unit tests green, `PR gate (verify.sh)` green, and `raamses-claude-reviewer` `APPROVE`.

### Wave 1 — Quick Wins, Accessibility & Polish (Weeks 1–3)

| # | PR Scope | Key Files | Tier | Acceptance / Success Signal |
|---|---|---|---|---|
| W1.1 | **Kind streaks & real coins** (stop wiping daily streak on 1 wrong answer; wire `addCoins` / summary `+N` coins / `QuestPanel` `todayQuests`) | `PracticeMode.tsx`, `ProfileContext.tsx`, `BadgeCollection.tsx`, `QuestPanel.tsx` | `t1` | Mistake never resets daily streak; coins persist; unit tests prove both |
| W1.1b | **Decouple day-streak displays & functional profile updaters** (point `PracticeHeader` `app.streakTooltip` and `CelebrationTray` at calendar `dailyStreak`, keep `profile.streak` as combo, switch `incrementStreak`/`resetStreak`/`updateMascot` to functional updaters) | `PracticeHeader.tsx`, `CelebrationTray.tsx`, `ProfileContext.tsx` | `t1` | Mistake never resets displayed day-streak; same-tick profile writes never clobber coins |
| W1.2 | **Hebrew-clean HUD & Summary** (replace English `"Stars"`, `"Lv"`, `"merged"`, `"{n}s"` with `t()` keys; raise 9px/10px instructions to `text-xs`/`text-sm`; drop `uppercase tracking-widest` on Hebrew) | `SessionSummary.tsx`, `BubbleGameContainer.tsx`, `he.json`, `en.json` | `t1` | 0 English leaks on Hebrew summary/HUD; readable at 375px |
| W1.2b | **Finish HUD level key & remaining 10px chips** (add `game.levelShort`, switch `e2e/bubble-bugfixes.spec.ts:202` to `data-testid="hud-level"`, raise `Bubble.tsx:337` and `BadgeCollection.tsx:89` from `text-[10px]` to `text-xs`) | `BubbleGameContainer.tsx`, `e2e/bubble-bugfixes.spec.ts`, `Bubble.tsx`, `BadgeCollection.tsx`, `he.json`, `en.json` | `t2` | Zero English `Lv` leak in Hebrew HUD; no `text-[10px]` left on arcade/badge chips |
| W1.3 | **Motion-safe + typography foundation** (`<MotionConfig reducedMotion="user">`, reduced-motion CSS block, `@utility unicode-bidi-isolate`, `--font-rubik`, Rubik weights `800;900`) | `App.tsx`, `index.css`, `index.html` | `t1` | Built CSS contains `unicode-bidi:isolate` and reduced-motion rules |
| W1.4 | **Logical RTL classes + accessible SagaMap + 44px shop targets** (`end-*`/`me-*`/`ms-*`; `role="button"`, `tabIndex`, keyboard Enter/Space, locked-node shake; `min-h-[44px]` shop buttons) | `PracticeFeedback.tsx`, `LessonModal.tsx`, `SagaMap.tsx`, `TreasureShop.tsx` | `t1` | Keyboard traverses SagaMap; locked tap gives feedback; 44px targets |
| W1.5 | **Pause means pause + game-over audio** (`isPaused` freezes Blitz clock/spawn loop; `playGameOver` on Bubble/Practice; MemoryDuel sound effects fixed; two-step exit) | `useGameEngine.ts`, `BubbleGameContainer.tsx`, `MemoryDuelGame.tsx`, `MathInvadersGame.tsx` | `t1` | Blitz timer stops when paused; `playGameOver` plays correctly |
| W1.6 | **Comparison routing + `MathStrategy` fallback fix** (`type.startsWith('compar')` in `MathModule.ts:76` + fix `MathStrategy.ts:168-171` flip bug + bound `SUBTRACTION_ZERO` to `maxLimit` + `simpleSumPair` guard) | `MathModule.ts`, `MathStrategy.ts`, `ProblemFactory.ts`, test | `t1` | `'comparison'` returns `compare`; anti-repeat & node-config tests green |
| W1.7 | **Finish sound centralization + remove dead hooks** (migrate 6 raw `soundGarden` ternaries to `useSoundManager`; delete dead `useSound.ts` / `useMusicalSound.ts` in separate PR) | `BubbleGameContainer.tsx`, `MathInvadersGame.tsx`, `MemoryDuelGame.tsx` | `t1` | `soundGarden` only in settings/context |
| W1.8 | **Bundle splitting** (`lazy()` `ParentDashboard` / `PetScreen` / heavy games, dynamic `firebase/analytics`, vendor `manualChunks`, split `reading.json` per round via `import.meta.glob`) | `vite.config.ts`, `App.tsx`, `firebase.ts`, `useAnalytics.ts`, `bank.ts` | `t2` | Entry chunk `<= 500 kB`; `PrepScreen` `<= 300 kB` at entry |
| W1.9 | **Vault truth sync** (close stale `LESSON` dead-code item already fixed in `54079a1`, refresh `feature-inventory.md`, `backlog.md`, `known-issues.md`, `INDEX.md:19,66`) | `vault/INDEX.md`, `vault/roadmap/*.md`, `vault/architecture/feature-inventory.md` | `t0` | Zero vault claims contradicted by code search |
| W1.10 | **Parent analytics consent gate & `PRIVACY.md`** (block GA4 events until parent opts in) | `useAnalytics.ts`, `ParentDashboard`, `PRIVACY.md` | `t2` | Unit test proves 0 events before consent |

### Wave 2 — Retention, Fun & Parent Value (Weeks 4–7)

- **W2.1 Calm session-end celebration:** animated 0–3 star reveal, mascot cheer, confetti at `>= 80%` accuracy, "next node" button (`SessionSummary.tsx`, `t1`).
- **W2.2 Curved trail path & world scenery on `SagaMap`:** connect nodes with dashed SVG trail + mascot "you are here" + per-world scenery (`t1`).
- **W2.3 Unified mascot animations:** give lion/ant full happy/excited/sad/encouraging body moves (`Mascot.tsx`, `t1`).
- **W2.4 Prep Learn warmth & retry:** allow 1 retry before reveal in Learn mode only (Mock unchanged), finish on medium difficulty, add mascot + correct/wrong sounds + auto read-aloud (`t1`).
- **W2.5 "Today's 5" daily mixed loop:** 3 core + 2 prep, forgiving streak (1 skip day/week) (`t1`).
- **W2.6 Shared coins/stars across core + prep:** move exam phrasing out of child-facing copy to parent view (`t2`).
- **W2.7 Weekly parent summary:** ✅ **Shipped early in `PA-3` (PR #386 `6781008`, 2026-12-28)** — localized WhatsApp-copyable 7-day summary with selectable fallback textarea (currently surfaces **1 Math focus + up to 2 Prep weak types**; expanding Math-only summaries to 3 items is an optional follow-up).
- **W2.8 6 lessons for weakest map nodes + age ≤ 6 number pad / still bubbles** (`t1`).

### Wave 3 — Future Bets & Expansion (Weeks 8–12)

- **W3.1 Read-aloud in core game** (word problems & lessons for early readers, `t1`).
- **W3.2 Same-device family play / Ghost Race** (pass-the-phone duel, family only, `t1`).
- **W3.3 Weekly mascot story chapters** (`InteractiveStoryScene`, `t1`).
- **W3.4 Post-exam "Brain Gym"** (unlabelled reasoning practice using proven generators, `t1`).
- **W3.5 Offline-ready installable PWA + local share card** (only after W1.10 consent gate, `t2`).

---

## Explicitly Out of Scope (Do Not Build Yet)

1. Accounts, cloud sync, or school licenses (preserve local-first privacy).
2. Online multiplayer, public leaderboards, or chat (child safety).
3. Paywall or ads (trust + privacy).
4. Runtime AI-generated Hebrew questions (HMA's edge is Dicta-checked, human-approved original content).
5. Push notifications, punishing streaks, percentiles, or "gifted" labels (wellbeing).

---

## Cloud Execution Loop (`DONE WHEN` per PR)

1. Create a branch from `main` for one item above.
2. Implement strictly within the item's scope (`<= 6` files, `< 200` lines/file, LF endings, no new `any`, original content only).
3. Verify locally:
   ```bash
   npx tsc -b
   npx eslint <changed files>
   npx vitest run <targeted tests>
   npm run build
   ```
4. Update the matching `vault/` doc in the same PR when behavior changes.
5. Open a PR with head SHA, diff stat, test evidence, and 375px/768px screenshots for UI changes.
6. Wait for `PR gate (verify.sh)` + `raamses-claude-reviewer` `APPROVE`.
   - `t0` / `t1`: auto-merge applies once green & approved.
   - `t2` (`e2e/`, `scripts/`, `.github/`, `package.json`, `*.config.*`, storage/privacy/deploy): leave open for Ram to merge.
7. Never manually merge `t2` PRs or deploy without Ram's go. Never include internal host IPs/ports or secrets in PRs or repo files.

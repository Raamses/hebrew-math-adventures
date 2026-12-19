---
type: decision
status: accepted
date: 2026-12-05
updated: 2026-12-14
project: hebrew-math-adventures
decision: "Gifted-prep Stage B: verbal / quant / figural sections, Stage-B mock, RTL series order, figural v2 oracles, read-aloud, strategy lessons, content targets"
related: [decisions/2026-11-gifted-prep-stage-a, decisions/2026-11-creative-math-part-4, rules/rtl-hebrew, rules/math-curriculum, rules/architecture, rules/quality-gates, rules/game-flow]
tags: [gifted-prep, stage-b, mock, figural, rtl, tts, content-policy, decision]
---

# ADR: Gifted-prep Stage B

**Date:** 2026-12-05 · **Status:** Accepted (Ram 2026-12-14, "Approved, go for it" + §5 balanced 2×2 option-set amendment "1. Go with a"; Pi vault Fleet/SDLC/Decisions.md commit 0c3fb83).
**Builds on:** [[decisions/2026-11-gifted-prep-stage-a]] (§5 PrepItem contract, §6 determinism, §7 storage, §8 original content, §9 wellbeing, Niqqud, Content pipeline). Everything there still binds unless changed below.
**Sources:** Ram's D0–D5 (vault `Fleet/SDLC/Decisions.md`, 2026-12-05); fleet `HMA-StageB-GOAL-agy-win-2026-12-05.md` (Part 3 §4 graph, §5 node specs); format brief `vault-docs/hma-giftedness-format-brief.md` (§2 sections, §3 timing, §4 RTL); Stage B 1/4 contract [`../plans/2026-11-stage-b-1-verbal-analogies-spec.md`](../plans/2026-11-stage-b-1-verbal-analogies-spec.md) (moved from the repo-root `STAGE-B-SPEC.md` by U3, #333, merged).

## Context
Stage B (שלב ב׳) runs at national centres in March–April 2027: three 4-option sections (verbal, quantitative, figural), each preceded by an example read aloud, a strict per-section timer, no going back to an earlier section, no negative marking, series and matrix rows read right to left. Stage A is done (2026-11-30). Today `PrepSection` is `reading | language | math`, and shape puzzles ride inside `math`: `pictureItem` holds 2 of the 31 `MAKERS` slots (`engine/arithmetic.ts:116-123`), and half of those are shape puzzles (`engine/pictures.ts:109-111`). The matrices (`engine/figureGrid.ts:18-21`) use one shape per row and one colour per column at d1–d2, and only d3 is a Latin square (shape and colour). There is no Stage-B mock and no TTS. Target: Stage B live by 2027-02-28.

## 1. Binding decisions (Ram, 2026-12-05)
| Id | Decision |
|---|---|
| D0 | Build all of Stage B now, the mock (B5) included; not gated on the referral letter (due by 2026-12-22). If the child is not referred, agy-win asks Ram whether to finish or stop. |
| D1 | agy-win orchestrates the track; AmosBot hands over gifted-prep cards by the HOLD protocol (card 99012cc1). HMA v3 cards stay with AmosBot. agy-win is blind solver and advisory reviewer, never the binding gate. |
| D2 | `PrepSection` gains `verbal`, `quant`, `figural`. Stage-A sections untouched. |
| D3 | Difficulty stays `1 \| 2 \| 3`; Stage-B d3 = combined rules. **No storage schema bump:** `schemaVersion: 1` stays. New stored fields are optional; a bump needs its own ADR amendment approved by Ram. The precedent for an optional top-level `PrepProgressState` field is `niqqud` (`engine/storage.ts:39`), not the G7.2 `attempts` fields: `migratePrepProgress` (`storage.ts:33-40`) copies `attempts` whole but rebuilds the top level from a fixed field list, so any top-level field without its own line is dropped on load. |
| D4 | agy-win drives each card with a goal and one Claude subagent; the Pi builder is not the default lane. Every card is still a board card and every PR goes through the gate. |
| D5 | Hebrew review: at most 30 items per round, one round in flight. |

## 2. Sections (B1)
- `type PrepSection = 'reading' | 'language' | 'math' | 'verbal' | 'quant' | 'figural'`. `SECTION_ORDER` (Stage A) stays `['reading', 'language', 'math']`; new `STAGE_B_ORDER = ['verbal', 'quant', 'figural']`. `SECTION_EMOJI` gains `verbal 🗣️`, `quant 🧮`, `figural 🔷`. `prep.sections.{verbal,quant,figural}` keys land in he.json and en.json together.
- **verbal** = one bag deck over the reviewed bank items of kinds `verbal-analogy`, `verbal-odd-one-out` (C4), `word-meaning`, `sentence-completion` (synonym/antonym pairs from C6 ship as `word-meaning` items; no new kind). Skill = the item's own tag.
- **Pooling (shared, not moved):** the `va-*`, `word-meaning` and `sentence-completion` bank items **stay** in the Stage-A `language` pool (Stage-A continuity) **and also** feed `verbal`. One bank item becomes a `PrepItem` with the section it was drawn for: `section: 'language'` from `languageItems`, `section: 'verbal'` from the verbal builder. B1 gives `drawLanguagePool` (`engine/bank.ts`) a `section` parameter for this. Today it hard-codes `'language'`. `verbal-odd-one-out` is a Stage-B-only kind and never enters `language`. The shared `seenIds` stops a recent item from coming back in either section. Attempts keep the section they were drawn for, and B8 splits Stage-A and Stage-B attempts by `attempt.section`.
- **quant** (`buildQuant` in `engine/sections.ts`, registered by B1) = the procedural math kinds minus shape puzzles. Per 10 items (2 + 2 + 2 + 1 + 3 = 10):
  - 2 **series**: v1 `sequenceItem` (`engine/mathPatterns.ts`, skill `number-pattern`) from B1; B4 swaps both slots to number series v2 (§6), ≥ 1 interleaved from d2.
  - 2 **arithmetic**: `exerciseItem`, and `missingItem` or `balanceItem` (`math-exercise`, `math-missing`).
  - 2 **word problems**: `wordItem`, `storyItem` (`math-word`).
  - 1 **number-picture**: `numberPictureItem` only, never `figureItem` or `pictureItem`.
  - 3 **reasoning**: 1 number-sense item (`math-compare`, `math-place-value`, `math-double-half`, `math-money` or `math-odd-one-out`; `number-pattern` is excluded because the series slots already cover it) + 2 C3/C5/C7 reasoning items (the `REASONING_TAGS` makers, `engine/adaptive.ts:33-36`).
  - Difficulty by `difficultyAt`; repetition guard (`buildGuarded`) as today.
- **figural** = the shape-puzzle makers only. Per 8 items: 3 series, 3 matrices, 1 odd, 1 analogy. Items get `section: 'figural'` and a skill tag per family: `figure-series`, `figure-matrix`, `figure-odd`, `figure-analogy` (B1 adds them to `SKILL_TAGS` and the `prep.skills` locale keys).
  - **Wrapper:** `figureItem` (`engine/pictures.ts:87-105`) cannot be reused as is. It hard-codes `section: 'math'`, `skill: 'picture-puzzle'` and the `math-figure:` id prefix, and picks its stem from `FIGURE_STEM[p.kind]`, a map keyed by the v1 `FigurePuzzle.kind` (`rotation | size | count | matrix | odd | analogy`). The v2 makers return new kinds. B2 adds `engine/figuralBuild.ts` with `figuralItem(seed, difficulty, family)`. `family` is `'series' | 'matrix' | 'odd' | 'analogy'` and comes from the caller, not from `p.kind`. It maps the family to the skill (`figure-<family>`), the id prefix (`figural-<family>:<d>:<seed>`) and the existing stem `mathNiqqud.figureStems[family]` (the four keys already exist, so there is no new content). `section` is always `'figural'`. `kind` stays `math-picture`, the drawn-options contract (`types.ts:3-4`). Options, `optionFigures` and `answerIndex` are built as in `figureItem`. `pictures.ts` is not edited.
  - **Rollout, exact rule:** B1 does **not** register `figural`, so there is no tile until B2. B2 registers `buildFigural` in `sections.ts` with the 8-slot mix: matrices from `figureGrid2.ts`, odd from `oddPuzzle` (`figureGrid.ts:52`), analogy from `analogyPuzzle` (`figureAnalogy.ts:116`). Until B3 lands, the 3 series slots are also filled with v2 matrices, so B2 ships 6 matrices + 1 odd + 1 analogy. B3 switches those 3 slots to `figureSeries2.ts`, which gives 3 + 3 + 1 + 1.
- **Stage-A unchanged:** `math` keeps its mix (skill `picture-puzzle`: about 1 shape puzzle in 31 items in `buildMath`; under the adaptive floor, picture puzzles are at least 2 of 18 items (1 in 9), half of them shapes), `language` keeps its pool (incl. #323 analogies), `MOCK_PLAN` and `mock.ts` are not edited. Stage-A hub, mock and e2e behave byte-for-byte as before (existing e2e unchanged and green is the evidence).
- **Hub:** PrepHub gets a separate "Stage B" track (heading `prep.hub.stageB`) below the Stage-A sections. A Stage-B section tile shows only when its builder exists and returns ≥ 1 item (empty bank → no tile, no "soon" placeholder); the track and its mock button hide when no Stage-B section has content.
- **Storage:** `PrepAttempt.section` and `PrepMockResult.sections` take the new values through the widened union; no migration. Stage-B mocks are recognised by their section keys (any of verbal/quant/figural), so no `track` field is added.

## 3. Stage-B mock (B5): `MOCK_PLAN_B` in `engine/mockB.ts`
| Order | Section | Items | Seconds | Pace |
|---|---|---|---|---|
| 1 | verbal | 10 | 7 × 60 | 42 s/item |
| 2 | quant | 10 | 8 × 60 | 48 s/item |
| 3 | figural | 8 | 7 × 60 | 52 s/item |
Total 28 items, 22 min timed (within 20–25 min for age 7–8); example screens are untimed and extra. `buildMockB` mirrors `buildMock`: a section without content is left out, not faked.
- **Example first:** before each section's timer starts, one example item (difficulty 1, drawn with that section's builder from a fixed per-section seed and excluded from the timed items). The child answers, sees the key and the explanation, then taps "start" (`prep.mockB.start`). Not scored, not stored. Read aloud automatically when B6 is on and a he-IL voice exists; otherwise text only.
- **Timer:** strict per section, calm (neutral colours throughout, no red, no flashing, no ticking sound, no countdown animation), `aria-live="off"`. Pause → Quit is the 2-step exit from [[rules/game-flow]]; pausing stops the timer. On expiry the section ends at once and the next section's example screen opens; unanswered items count blank (0).
- **Within a section:** free skip and return. A numbered strip (RTL, item 1 rightmost) shows answered / blank; any item can be opened and its choice changed until the section ends. "Finish section" with blanks left shows one gentle reminder ("never leave a blank, guessing costs nothing", `prep.mockB.blanksLeft`) with "go back" and "finish anyway".
- **No backtracking across sections:** a finished section's answers are frozen; no UI path leads back to it (Q1 tests this).
- **End report:** new component `MockResultsB.tsx`, in B5b. Stage-A `MockResults` (`MockScreens.tsx:55`) takes `PartResult` (correct / total / blank) and has no time field, so it is not reused. `MockResultsB` shows per section answered / correct / total and time used, plus the strategy tip of §8 (the static `prep.mockB.tip` string, so B5 does not depend on B7). Time used is display-only: `MockSectionB` reports seconds used per section, and `PrepMockResult` is not widened. **No** "gifted" wording, percentiles, pass/fail, grades or rank. Result stored with `recordMock` in the same `mocks` list as Stage A (cap `MAX_MOCKS` 20 shared), `schemaVersion: 1`.
- New component `MockSectionB.tsx` (Stage-A `MockSection.tsx` keeps its one-way flow); every file < 200 lines.

## 4. RTL and bidi order (B2, B3, B4)
- Per brief §4, figural series, number series and matrix rows read **right to left**. Generators emit logical order `[0, 1, 2, …]`, `null` / `'?'` last. Renderers pin `dir="rtl"` on the row or grid element itself (not inherited, as the analogy row does today): item 0 rightmost, `?` leftmost on series; matrix rows top to bottom, each right to left.
- **Number series:** B4 adds `PrepStem.series?: readonly string[]` (terms in logical order, `'?'` for the asked term), rendered as an RTL row in which every term is its own `dir="ltr"` `unicode-bidi-isolate` span (`BidiText` / `ltr()` convention), so `125` never reads `521` while the flow stays RTL. Stage-B quant series use `series`; Stage-A `math-sequence` keeps its LTR `equation` line (Stage A unchanged; switching it is a follow-up for Ram).
- **Repetition guard for `series`:** `itemNumbers` and `stemKey` (`engine/sections.ts:27-38`) read only `equation`, `pictureLines`, `pyramid`, `triangle` and `text`, so they cannot see `stem.series`. B4 extends both: `itemNumbers` adds the `series` terms, and `stemKey` uses `series.join('|')` before the text fallback. Otherwise the guard would not catch two series that repeat numbers or a whole series.
- Explanations keep isolating every number run with `ltr()`. Each renderer gets a layout test like `analogyLayout.test.tsx` asserting DOM order, `dir`, and isolation.

## 5. Figural v2 and oracle guarantees (B2, B3)
**Figure extensions (optional fields, absent = today's figure):** `fill?: 'solid' | 'outline' | 'striped'` and `marks?: readonly ('top' | 'right' | 'bottom' | 'left')[]` (small dots drawn on the cell frame, physical sides, stored sorted). `canon` and `label` include both, so `label` stays the equivalence key; `figureSymmetry.test.ts` extends to them. Stage-A makers never set them.
**Rules count invariants:** "attribute X is constant across the grid/row" is a rule, so a distractor may break an invariant.
- **Matrices v2** (`figureGrid2.ts`, `figureGridOracle.ts`; `figureGrid.ts` untouched): rules = count progression (+1 or −1 along each row), element addition/removal (one mark added or removed per step), union overlay (`marks(row r, col 3) = marks(col 1) ∪ marks(col 2)`, cols counted from the right), plus the existing Latin squares (shape, colour).
  - **Union axis (confirmed by Ram, 2026-12-14):** horizontal union inside each row, `col 1 ∪ col 2 = col 3` per row, read right to left (the directive's "row 1 + row 2 = row 3" vertical form is not used). That matches the brief's right-to-left reading of matrix rows and the row direction of the other rules. Only one axis is supported; both axes in one generator are out of scope, because a grid could satisfy both and the oracle would reject it as ambiguous. d1 = 1 changing rule: row-direction progression / marks / union, or single-axis `rowConst` / `colConst` (shape by row or colour by column), everything else constant; d2 = 2 changing rules on different attributes, one along rows and one along columns; d3 = combined: union overlay, count progression, or add/remove marks together with a Latin square on another attribute, both changing within each row.
  - **Visible `figural` rollout until B3:** 6 v2 matrices + 1 odd + 1 analogy (§2); the 3 series slots switch to `figureSeries2.ts` when B3 lands.
- **Series v2** (`figureSeries2.ts`, `figureSeriesOracle.ts`; `figureSeries.ts` untouched). It is a new file because its rules use `fill`/`marks` and must pass the stricter 10k oracle sweep below, and doing that inside `figureSeries.ts` would change the Stage-A series (and their seeds) that `math` ships today. Rules = size cycle, fill cycle (period 3), colour cycle (period 2 or 3, paired only at d2/d3 — never alone at d1), element addition/removal, rotation; size, fill and colour each start at an independent random phase. d1 = 1 rule; d2 = 2 rules with the same period; d3 = combined: 2 rules with different periods (e.g. rotation every step + fill period 3) or 3 rules (size + fill + colour period 2, composite period lcm(3, 3, 2) = 6, so copying 3 steps back fails). Always **4 shown cells + `?`**, so every row is 5 cells and fits a 375 px screen without wrapping; 4 shown cells pin every rule (period 3 shows one full repeat, period 2 two, a turn its fixed step, marks all 4 steps). Options are the balanced 2×2 set (key / A′ / B′ / A′B′), as for Matrices v2 (see Sweep guarantees). The oracle rejects a board without exactly one missing cell (Fix Round 1, PR #342).
- **Sweep guarantees** (one test file per family, **10,000 seeds × 3 difficulties**): an independent oracle with a wider rule catalog than the generator (pattern of `analogies.test.ts`) finds exactly one completion and exactly one matching option, the key; no two options share a `label` after `canon`; balanced 2×2 option set (key / A′ / B′ / A′B′): two distractors break 1 rule (one on attribute A, one on attribute B) and one distractor breaks 2 rules (both A′ and B′), so every varying attribute splits 2:2 across the 4 options (preventing majority-vote solving from options alone; applies to both B2 matrices and B3 series) (oracle-checked, not trusted from the generator; amended by Ram 2026-12-14, "1. Go with a"); answer index uniform over 0–3 (χ² with 3 df below 11.34, p = 0.01).
  - **Runtime:** generator mean < 1 ms per item, and p99.9 < 5 ms, measured in the sweep. The sweep has one `it` per difficulty (10,000 items each). With the oracle, each `it` must finish in ≤ 10 s, so a family takes ~10–30 s and stays inside the 30 s per-test `testTimeout` (`vitest.config.ts:28`) and `verify.sh`. A 5 ms mean would not fit: 30,000 × 5 ms = 150 s. `PREP_SWEEP` (as in `analogies.test.ts:10`) lowers the seed count for local runs, never in CI.
- **Mix (clean split, no duplicate generators in one section):** `figural` draws **all** its series from `figureSeries2.ts` and **all** its matrices from `figureGrid2.ts`. v1 `seriesPuzzle` (`figureSeries.ts`) and `matrixPuzzle` (`figureGrid.ts:15`) stay Stage-A only (the `math` mix via `pictures.ts`) and are never called by `figural`. The v2 rule catalogs (size cycle, rotation, Latin squares) re-implement the v1 rules they need under the oracle, so v1 and its near-identical rotation, size and count generators never run in the same section as v2. Odd-one-out and figural analogies keep their current makers, shared with Stage A: `oddPuzzle` (`figureGrid.ts:52`) and `analogyPuzzle` (`figureAnalogy.ts:116`), wrapped by `figuralItem` (§2). v2 stays out of the Stage-A math mix.

## 6. Quant series v2 (B4)
- New rule `interleaved`: two independent series alternate (odd positions one arithmetic series, even positions another, e.g. `2, 20, 4, 18, 6, 16, ?`), 7 shown terms, numbers 0–100 for d2, 0–200 for d3; d1 stays constant step. Distractors: the other series' next term, a step slip, an off-by-one. Exactly one answer, proven by a brute-force rule search over 3,000 seeds × 3 difficulties (picture-puzzle precedent). Stage-B difficulty mix per §2; B4 switches the 2 `buildQuant` series slots from v1 `sequenceItem` to the v2 maker in `engine/sections.ts`, and extends the guard (§4). RTL layout test per §4.

## 7. Read-aloud / TTS (B6)
- Web Speech API, `lang: 'he-IL'`, a voice whose `lang` starts with `he`. The read-aloud button renders only when such a voice is listed (re-checked on `voiceschanged`); none → no button, no error.
- Behind a per-profile flag `readAloud?: boolean` in `PrepProgressState` (`types.ts`; optional, schema v1, absent = off), switched in the hub next to the niqqud switch. The flag is wired like `niqqud`:
  - `migratePrepProgress` in `engine/storage.ts` gets a `readAloud` line modelled on the `niqqud` line (`storage.ts:39`). Without it the flag is dropped on every load.
  - `PrepProgressContext.tsx` exposes `readAloud` and `setReadAloud`, as it does `niqqud` / `setNiqqud` (`:11-12, 36-41`).
  - A save → load round-trip persistence test covers the flag.
  - Off by default, so mobile-chrome and webkit e2e never touch speech.
- **What is read and how it gets there:** the question text (`stem.text`, or `textNiqqud` when niqqud is on), then the options in order, each with its letter (א–ד); figure options are read by their Hebrew `label`. Nothing is sent off the device. `ItemStem` only receives `stem` (`ItemStem.tsx:62`), and `OptionList` renders the options, so neither component has both. `ReadAloudButton` is therefore a sibling rendered by the screen that holds the item: `LearnSession`, `MockSection` and `MockSectionB` each render `<ReadAloudButton stem={item.stem} options={pickOptions(niqqud, item.options, item.optionsNiqqud)} niqqud={niqqud} />` next to `<ItemStem>`. `ItemStem` and `OptionList` are not edited.
- **Split (each part ≤ 6 files):**
  - **B6a** (state, hook, button): `types.ts`, `engine/storage.ts`, `context/PrepProgressContext.tsx`, `components/ReadAloudButton.tsx` (the `useHebrewVoice` hook and the button in one file), `he.json`, `en.json`.
  - **B6b** (wiring): `PrepHub.tsx` (toggle), `LearnSession.tsx`, `MockSection.tsx`, `MockSectionB.tsx` (including the automatic read of the §3 example). B6b runs after B6a and B5a.
- Unit tests mock `window.speechSynthesis` for voice present (button shown, `speak` called with he-IL) and voice absent (button hidden).

## 8. Strategy mini-lessons (B7) and parent / adaptive (B8)
- **B7:** 4 one-minute cards, kid Hebrew, original wording: (1) eliminate the options that cannot be right; (2) skip and come back, inside the section only; (3) check the rule on every row and column; (4) never leave a blank, no points are taken off. Reachable from the Stage-B hub at any time; shown once before the first Stage-B mock, remembered in `strategySeen?: boolean` (optional, schema v1). Split (each part ≤ 6 files):
  - **B7a** (cards): `components/StrategyCards.tsx` (the 4 cards; the text lives in locale keys), `PrepHub.tsx` (opens the cards as an in-hub sheet; no new route), `he.json`, `en.json`.
  - **B7b** (first-mock gate): `types.ts` (`strategySeen?` on `PrepProgressState`), `engine/storage.ts` (a `strategySeen` line in `migratePrepProgress`, modelled on `storage.ts:39`), `context/PrepProgressContext.tsx` (`strategySeen` + `markStrategySeen`, as `niqqud` / `setNiqqud` at `:11-12, 36-41`), `MockRoute.tsx` (shows `StrategyCards` before the first Stage-B mock). B7b adds a save → load round-trip persistence test and runs after B7a and B5b.
- **B8:** `PrepParentProgress.tsx` is only the 55-line expand / collapse wrapper and is not edited. `PrepProgressPanel.tsx` has no section groups today: it lists the 3 weakest skills and one row per skill (`engine/progress.ts`, `derivePrepTypeProgress`), across all sections. B8 changes:
  - `engine/progress.ts`: a grouping helper that splits attempts by `attempt.section` into Stage A (`reading` / `language` / `math`) and Stage B (`verbal` / `quant` / `figural`), each with its own type rows.
  - `PrepProgressPanel.tsx`: renders those groups (a Stage-A group, then one group per Stage-B section that has attempts). Weakest and recent mistakes stay as today.
  - New `engine/adaptiveB.ts`: Stage-B adaptive weighting, so `adaptive.ts` (167 lines) stays under 200. Within each Stage-B section it weights types by weakness, computed from that section's attempts only, with a floor of 1 item per type per session. This is the `ORIGINAL_FLOOR` pattern (`adaptive.ts:40`, floor 2 for Stage A) with a Stage-B floor of 1. `verbal` keeps the `seen` filter. A seed-sweep test proves every Stage-B section has more slots than types.
  - `LearnRoute.tsx`: routes `verbal` / `quant` / `figural` to `adaptiveB` (today only `math` is adaptive, `LearnRoute.tsx:23`).
  - `he.json` and `en.json`: group headings.
  - Stage-A adaptive math is unchanged.

## 9. Content targets and pipeline (C1p–C8)
- Carried over unchanged: original only (Stage-A ADR §8: never copy, scrape or paraphrase Ministry / Szold / Karni items); niqqud twins that strip to the plain text exactly, `niqqudProvenance` ("not been human-reviewed") in every bank file, Dicta Nakdan cross-check with counts logged in this ADR per round; content-word overlap ≤ 0.14 vs shipped items; agy-win blind-solves every draft and each disagreement or "two options fit" is a reviewer `flag` shown on Ram's phone review page; Ram approves the plain text; only `reviewStatus: "reviewed"` ships (`bank.test.ts`); promote passes **every** round's `decisions.json` (`node scripts/prep-content-promote.mjs r1 … rN`), or earlier rounds drop.
- **Targets:** verbal analogies ≥ 50 reviewed (round 1 va-001..024 + round 2 va-025..060, C3p/C5/C8); `verbal-odd-one-out` ≥ 20 reviewed (C4: kind + 30 drafts, bank empty until approval, #323 pattern); language round 3 ≥ 30 reviewed (C6: synonym/antonym pairs + harder sentence completion, 40 drafts); reading round 6 promoted with rounds 1–5 and the `rc-055` key repeat resolved (C1p: done 2026-12-15, `rc-055-q1` reworded, `KEY_REPEAT_REVIEWED` empty; see Content log).
- **Dicta log:** per round, words checked / agreed / disagreements / fields corrected, appended under "Content log" below.

## 10. Kid wellbeing and quality gates (Q1–Q3)
- No "gifted" labels, no percentiles, no pass/fail anywhere in UI copy; calm timers; the parent toggle (`giftedPrepEnabled`) stays the only entry to the section.
- **Q1:** `e2e/gifted-prep-stageb-mock.spec.ts`, Playwright clock API (no real waits): expiry advances the section, no back navigation, blanks counted; 7/7 green and listed in `e2e/pr-smoke.list`.
- **Q2:** screenshots at 375 and 768 of a matrix, a series, a verbal odd-one-out and an analogy; RTL checked by eye; Hermes `mac-e2e` green on B1, B5b, B6b.
- **Q3:** prep stays a lazy chunk; main bundle within ± 2 kB of main @ 503827a; golden-seed review page (~20 seeds per new figural rule) for Ram's one-time visual check.
- Every PR: lint, `tsc -b`, `verify.sh`, `raamses-claude-reviewer` APPROVE; Opus review on B2, B3, B5a, B5b; no `any`; files < 200 lines; he.json / en.json parity; ≤ 6 files, ≤ ~400 lines; this ADR updated in the PR that changes behaviour.

## Consequences
- Stage-B code is mostly additive: new files (`figuralBuild.ts`, `mockB.ts`, `figureGrid2.ts`, `figureSeries2.ts`, oracles, `MockSectionB.tsx`, `MockResultsB.tsx`, `ReadAloudButton.tsx`, `StrategyCards.tsx`, `adaptiveB.ts`), plus real edits to existing files. Planned source files per card, **at most 6 each** (tests extra):

| Card | Files | Count |
|---|---|---|
| B1 | `types.ts` (union, `figure-*` skill tags), `engine/sections.ts` (`buildVerbal`, `buildQuant`, `STAGE_B_ORDER`), `engine/bank.ts` (`section` parameter), `PrepHub.tsx`, `he.json`, `en.json` | 6 |
| B2 | `engine/figures.ts`, `components/PrepFigure.tsx` (`fill` / `marks`), `engine/figureGrid2.ts`, `engine/figureGridOracle.ts`, `engine/figuralBuild.ts` (new wrapper), `engine/sections.ts` (registers `buildFigural`) | 6 |
| B3 | `engine/figureSeries2.ts`, `engine/figureSeriesOracle.ts`, `engine/figuralBuild.ts` (series family), `engine/sections.ts` (3 series slots) | 4 |
| B4 | `types.ts` (`PrepStem.series`), `components/ItemStem.tsx` (RTL series row), `engine/numberSeries.ts` (v2 maker; or `mathPatterns.ts` if it stays < 200 lines), `engine/sections.ts` (series slots, `itemNumbers` / `stemKey`) | 4 |
| B5a | `engine/mockB.ts`, `components/MockSectionB.tsx`, `he.json`, `en.json` (all `prep.mockB.*` keys) | 4 |
| B5b | `components/PrepScreen.tsx`, `components/MockRoute.tsx`, `PrepHub.tsx` (Stage-B mock button), `components/MockResultsB.tsx` | 4 |
| B6a | `types.ts`, `engine/storage.ts`, `context/PrepProgressContext.tsx`, `components/ReadAloudButton.tsx`, `he.json`, `en.json` | 6 |
| B6b | `PrepHub.tsx`, `LearnSession.tsx`, `MockSection.tsx`, `MockSectionB.tsx` | 4 |
| B7a | `components/StrategyCards.tsx`, `PrepHub.tsx`, `he.json`, `en.json` | 4 |
| B7b | `types.ts`, `engine/storage.ts`, `context/PrepProgressContext.tsx`, `MockRoute.tsx` | 4 |
| B8 | `components/PrepProgressPanel.tsx`, `engine/progress.ts`, `engine/adaptiveB.ts` (new), `components/LearnRoute.tsx`, `he.json`, `en.json` | 6 |

- `sections.ts` is 93 lines today. If B1–B4 would take it past 200 lines, the Stage-B builders move to a new `engine/sectionsB.ts` in place of the `sections.ts` edit, and the card's file count stays the same.
- **Dependencies:** B1 → B2 → B3; B1 → B4; B1 → B5a → B5b; B6a + B5a → B6b; B7a + B5b → B7b; B1 → B8 (best after B2–B4, so the groups have all three sections).
- **Cards that share a file run one after another**, in the order given. No two of them are in flight at the same time:
  - `types.ts`: B1 → B4 → B6a → B7b.
  - `engine/sections.ts`: B1 → B2 → B3 → B4.
  - `engine/figuralBuild.ts`: B2 → B3. B3 relies on B2 for `fill` / `marks` in `figures.ts` and `PrepFigure.tsx` and does not edit them.
  - `engine/storage.ts` and `context/PrepProgressContext.tsx`: B6a → B7b.
  - `PrepHub.tsx`: B1 → B5b → B6b → B7a.
  - `MockRoute.tsx`: B5b → B7b.
  - `MockSectionB.tsx`: B5a → B6b.
  - `he.json` / `en.json`: B1 → B5a → B6a → B7a → B8.
- Shared `mocks` cap (20) now holds both tracks.
- Open for Ram (not blocking): switch Stage-A `math-sequence` to the RTL `series` row after Stage B ships.

## Content log
(Dicta cross-checks and round outcomes, appended per round.)

- **2026-12-15 — Reading round 6 + `rc-055-q1` (C1p, on main @ `1fa49229`, after `dd8725a1`).** Round 6 (`rc-141..rc-160`, 20 passages) Ram-approved and promoted together with rounds 1–5. Card `6335a158`: `rc-055-q1`'s key (title) reworded, Ram approved, from "השמש: הכוכב הקרוב אלינו" to "השמש: כוכב ענקי של גזים לוהטים" (twin re-vocalized; it strips to the plain text). It no longer shares content words with `rc-055-q2`'s key ("כי היא הכוכב הקרוב אלינו"), so `KEY_REPEAT_REVIEWED` in `bank.test.ts` is empty; a synthetic copy with the old key proves the guard still fires.
- **2026-12-18 — `verbal-odd-one-out` kind + 30 drafts (C4, branch `feat/hma-sb-c4-verbal-odd-one-out`).** New `PrepKind` / skill tag `verbal-odd-one-out` ("איזו מילה יוצאת דופן?"), `BankVerbalOddOneOutItem` + `parseVerbalOddOneOutBank` (`engine/bankSchema.ts`), `VERBAL_ODD_ONE_OUT_ITEMS` (`engine/bank.ts`). `makeBuilders` takes the bank as a 4th argument: it joins the Stage-B `verbal` pool only, while Stage-A `language` keeps drawing `items + analogies` (§2, "never enters `language`"); `adaptiveB.ts` needs no change (verbal types are the item skill). 30 original drafts `vo-001..vo-030` in `content-drafts/gifted-prep/he/oddOneOut.json` (difficulty 10 × d1 everyday categories, 12 × d2 function / habitat / part-whole / attribute, 8 × d3 synonyms vs antonym, natural vs made light, container vs contents, time vs place words, word family ב-ש-ל, units); keys balanced 8/8/7/7 over answerIndex 0..3. Niqqud machine-vocalized by Claude, **not yet Dicta-checked** (log the cross-check here before the review round). Shipped `content/he/oddOneOut.json` is **empty** until Ram approves (#323 pattern); `scripts/prep-content-promote.mjs` now promotes `vo-NNN` decisions into it with the usual stamps, id carry-over and provenance. Locale key `prep.skills.verbal-odd-one-out` in he/en. Tests: `__tests__/verbalOddOneOut.test.ts`.
- **2026-12-19 — Verbal analogies round 2 (C5, PR #353, branch `feat/hma-sb-c5-analogies-r2`).** 36 original drafts `va-025..va-060` in `content-drafts/gifted-prep/he/analogies.json`: difficulty 12/12/12, keys 9/9/9/9 over answerIndex 0..3, 36/36 blind-solved. Dicta Nakdan cross-check (2026-12-19): 598 words, 511 exact, 71 ktiv-male letter differences, 16 vowel-pattern differences adjudicated in context, 1 field corrected (`va-055` explanation reworded to "ההפך של מעל", which removes the ambiguous "ממעל"). Fix R1: `va-025` replaced (the old "בוהן" was ambiguous: thumb or big toe) by "גלגל : אופניים :: כנף : ? → מטוס"; `va-057` became "רופא : אדם :: וטרינר : ? → כלב" with four single-word options; difficulty swaps `va-055` / `va-056` / `va-058` d3→d2 and `va-038` / `va-041` / `va-047` d2→d3. The `niqqudProvenance` Round 2 sentence is identical in the draft and the shipped file. Ram approved the plain text; ready for C8 promote.

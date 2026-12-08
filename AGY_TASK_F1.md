# AGY task: PR #337 fix round F1.1-F1.5 (review 2026-12-05 REQUEST_CHANGES)

Repo root for all paths below. ADR: vault/decisions/2026-12-gifted-prep-stage-b.md (PR #335, merged as d5d5e62). Decision F1.1: while the analogy bank items are NOT yet "promoted" by Ram's review, the verbal section must draw ONLY the language items pool; the analogy bank stays hidden (hub shows no verbal-analogy items) until a later card promotes them. ADR §2 / stage-a rule.

## 1) src/features/giftedPrep/engine/sections.ts — makeBuilders (F1.1)

`combinedLanguage = [...items, ...analogies]` merges the hidden analogy bank into verbal AND language. Remove it. Verbal draws only `items`; language still draws only `items` too (its pool is unchanged by this PR; do NOT add analogies there either). Keep the `analogies` parameter in the signature for API stability but prefix `_analogies` if TS flags it unused; note in the doc comment: "analogies stay hidden until the stage-a analogies promotion (ADR vault/decisions/2026-12-gifted-prep-stage-b.md PR #335)".

## 2) sections.ts lines ~91-95 — derive makers from adaptive (F1.2)

`NUMBER_SENSE` and `REASONING` arrays duplicate engine/adaptive.ts records. In adaptive.ts export `NUMBER_SENSE_MAKERS` and `REASONING_MAKERS` (add "also drives sections.ts quant slots" to their doc comment). In sections.ts delete both local arrays and derive:
    const NUMBER_SENSE: readonly Maker[] = NUMBER_SENSE_TAGS.map(t => NUMBER_SENSE_MAKERS[t]);
    const REASONING: readonly Maker[] = REASONING_TAGS.map(t => REASONING_MAKERS[t]);
Import { NUMBER_SENSE_TAGS, REASONING_TAGS, NUMBER_SENSE_MAKERS, REASONING_MAKERS } from './adaptive'. adaptive.ts must NOT import sections.ts (no cycle); verify.

## 3) sections.ts comments — F1.3 + F1.5

- QUANT_SLOTS doc comment (~line 98) currently says "2 arithmetic, 2 word, 1 number picture (never a shape puzzle), 3 reasoning". Correct per the actual 10 slots [series, exercise, word, picture, number-sense, series, missing|balance, word, reasoning, reasoning] to: "Per 10 items (ADR §2): 2 series, 2 arithmetic, 2 word, 1 picture, 1 number sense, 2 reasoning."
- Line ~25 STAGE_B_ORDER comment cites ADR 2026-12-gifted-prep-stage-b §2: change citations to `ADR vault/decisions/2026-12-gifted-prep-stage-b.md (PR #335)`. Do the same wherever §2 appears in the makeBuilders/verbal comments you touch.

## 4) src/features/giftedPrep/__tests__/stageBSections.test.tsx — F1.1 test + F1.4 mix pin

a. In the existing makeBuilders test 'registers verbal drawing from the combined pool...', rename to reflect the new rule and assert the hub filter: verbal items' ids must all come from LANGUAGE_ITEMS ids and intersect ANALOGY_ITEMS ids (exported from engine/bank) with an empty set. (Bank items carry an `id` field, e.g. va-###.)

b. New test 'verbal pool excludes the hidden analogy bank (F1.1)': builder = makeBuilders(READING_PASSAGES, LANGUAGE_ITEMS, ANALOGY_ITEMS).verbal; draw mulberry32(11), count 40; assert drawn ids ⊆ LANGUAGE_ITEMS ids and ∩ ANALOGY_ITEMS ids = ∅.

c. Mix pin (F1.4): import { LEARN_COUNT } from '../components/LearnRoute' (exported, = 12). New/extended test over buildQuant(mulberry32(7), LEARN_COUNT, noSeen) asserting every slot family per the 10-slot cycle (12 items = slots 0..9 + slots 0,1 again): math-sequence 3, math-word 3, math-picture 1, arithmetic family math-exercise + math-missing = 3 (slot 1 exercise, slot 6 missing/balance by seed parity — accept math-missing or math-scales at slot 6), number-sense family kinds (the NUMBER_SENSE makers' kinds) 1, reasoning family kinds 2. Map positions→slots in a comment.

Keep everything else in the files untouched. Vitest + RTL, no new deps. Do not modify other files.

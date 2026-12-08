# AGY task: fix round 2 for the F1 work (unit failures in verify.txt round 2)

Two root causes. Fix exactly as described.

## A) New shared leaf module src/features/giftedPrep/engine/mathMakers.ts (--new)

engine/sections.ts now imports the tag/maker records from engine/adaptive.ts, but adaptive.ts line ~16 imports buildGuarded from './sections' — a module-init cycle that crashes adaptive.test.ts ("Cannot read properties of undefined (reading 'map')" at sections.ts:85). Move the records into a NEW leaf module that only imports maker functions from the math* engine files (none of which import sections/adaptive):

Content of mathMakers.ts:
- import type { Difficulty, PrepItem } from '../types';
- import the maker functions adaptive.ts imports today: balanceItem, compareItem (mathCompare); doubleHalfItem, placeValueItem (mathNumberSense); oddOneOutItem, sequenceItem (mathPatterns); moneyItem (mathWorld); backwardsItem, countingItem, positionItem, sumDifferenceItem (mathReasoning); calendarItem, parityItem, pyramidItem (mathReasoning2); cluesItem, hiddenDigitItem, machineItem (mathReasoning3); scalesItem, triangleItem (mathReasoning4); logicItem (mathReasoning5); equalizeItem, legsItem (mathReasoning6).
- Move VERBATIM from adaptive.ts: NUMBER_SENSE_TAGS (6 strings), type NumberSenseTag, REASONING_TAGS (15 strings), type ReasoningTag, and the two maker records NUMBER_SENSE_MAKERS / REASONING_MAKERS (all six / fifteen mappings with their exact maker functions). Export all of them. local `type Maker = (seed: number, difficulty: Difficulty) => PrepItem;` as in adaptive.ts.
- Doc comment: shared by the adaptive selector (engine/adaptive.ts) and the Stage-B quant slots (engine/sections.ts).

## B) src/features/giftedPrep/engine/adaptive.ts

Delete the moved consts/types/records. Import from './mathMakers' what its own code still uses (NUMBER_SENSE_TAGS, REASONING_TAGS, NUMBER_SENSE_MAKERS, REASONING_MAKERS, and the two types). Keep the public surface stable for tests: also re-export from './mathMakers': NUMBER_SENSE_TAGS, REASONING_TAGS, NUMBER_SENSE_MAKERS, REASONING_MAKERS plus `export type { NumberSenseTag, ReasoningTag }`. Remove the now-unused maker imports from the math* files that only fed the moved records, keep buildGuarded import and everything else unchanged.

## C) src/features/giftedPrep/engine/sections.ts

Change the maker-records import to come from './mathMakers' instead of './adaptive' (NUMBER_SENSE_TAGS, NUMBER_SENSE_MAKERS, REASONING_TAGS, REASONING_MAKERS). Keep the derived NUMBER_SENSE/REASONING arrays and everything else as round 1 left it.

## D) src/features/giftedPrep/__tests__/stageBSections.test.tsx — F1.4 test

Slot 4 (number-sense) maker is item-seed dependent (pickBy(list, seed): NUMBER_SENSE_MAKERS[NUMBER_SENSE_TAGS[seed % 6]]); for seed 7 that is number-pattern → sequenceItem, so the drawn kind is math-sequence. Real seed-7 LEARN_COUNT=12 layout (verified): [0 math-sequence, 1 math-exercise, 2 math-word, 3 math-picture, 4 math-sequence, 5 math-sequence, 6 math-missing, 7 math-word, 8 math-hidden-digit, 9 math-triangle, 10 math-sequence, 11 math-exercise].

Rewrite the failing test body:
- expect(twelve).toHaveLength(LEARN_COUNT);
- exact pin: expect(twelve.map(i => i.kind)).toEqual(['math-sequence', 'math-exercise', 'math-word', 'math-picture', 'math-sequence', 'math-sequence', 'math-missing', 'math-word', 'math-hidden-digit', 'math-triangle', 'math-sequence', 'math-exercise']); with a comment mapping positions to the 10-slot cycle (positions 10,11 repeat slots 0,1).
- family counts: math-sequence 4 (slots 0 and 5 twice + slot 4 landing on number-pattern), arithmetic family (math-exercise + math-missing) 3, math-word 2, math-picture 1.
- slot-family membership: const numberSenseKinds = ['math-sequence', 'math-compare', 'math-missing', 'math-odd-one-out', 'math-place-value', 'math-double-half', 'math-money'] (number-pattern maps to sequenceItem; compare-item can emit math-missing), expect(numberSenseKinds).toContain(twelve[4].kind); const reasoningKinds = ['math-backwards', 'math-sum-difference', 'math-position', 'math-counting', 'math-parity', 'math-pyramid', 'math-calendar', 'math-machine', 'math-hidden-digit', 'math-clues', 'math-scales', 'math-triangle', 'math-logic', 'math-equalize', 'math-legs'], expect reasoningKinds to contain twelve[8].kind and twelve[9].kind.
- Keep the count-10 test as fixed in round 1 (3/1/2 for seed 7 is correct there).

No other changes anywhere.

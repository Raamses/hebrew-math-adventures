---
type: rule
rule_id: rtl-hebrew
severity: critical
applies_to: [hebrew-math-adventures]
trigger: always_on
category: compliance
project: hebrew-math-adventures
updated: 2026-08-08
tags: [rtl, hebrew, i18n]
---

# RTL & Hebrew Compliance (CRITICAL)

## Root direction
- `<html dir="rtl" lang="he">`

## CSS
- ALWAYS use **Logical Properties** (`ms-`, `me-`, `ps-`, `pe-`). NEVER use `left` or `right` for layout.

## Math exception
- All equations (e.g. `5 + 2 = 7`) MUST be wrapped in:
  ```html
  <div dir="ltr" className="unicode-bidi-isolate font-rubik">
  ```
  This prevents numbers from visually flipping order.

## Verification
- QA must visually verify the "Back" button is on the **Right** and "Next" is on the **Left**.

## i18n
- Use `react-i18next` selector API `t($=>$.key)` for end-to-end type safety. No hardcoded strings.
- Full Hebrew (RTL primary) + English (LTR secondary) via `i18next`.
- Switch document direction dynamically (`dir="rtl"`).

## W1.2 — Hebrew-clean HUD & Summary
- HUD/Summary strings are localized, never hardcoded: `summary.stars`, `game.secondsShort` (`{{count}} שנ׳` / `{{count}}s`), `game.fusionMerged` (`×{{multiplier}} · {{count}} ממוזגות`). The Summary coins card (`data-testid="summary-coins"`) uses `shop.coins`.
- On the HUD & Summary surfaces covered by W1.2 (`BubbleGameContainer.tsx`, `SessionSummary.tsx`), the minimum text size is `text-xs` (no `text-[9px]`/`text-[10px]`). Remaining `text-[10px]` sites in `Bubble.tsx:337` and `BadgeCollection.tsx:86` are tracked in `W1.2b`. NEVER apply `uppercase` or `tracking-widest` to Hebrew text.
- `data-testid="hud-level"` marks the HUD level badge. The visible `Lv {sessionLevel}` text is kept (deferred to `W1.2b`) until `e2e/bubble-bugfixes.spec.ts:202` (`getByText('Lv 3')`) migrates to that test id; `W1.2b` then adds `game.levelShort` and removes the English `Lv`.

> **This is the #1 rule.** Breaking RTL/Hebrew compliance is a release blocker.

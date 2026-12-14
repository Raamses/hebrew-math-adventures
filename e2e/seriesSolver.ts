/**
 * Pure, Playwright-free solver for the series ("14 → 15 → ? → 17") e2e helper.
 *
 * `slots` mirrors the SeriesView slots left-to-right: a number for a rendered value, `null` for the
 * slot holding the answer input. Slots that are neither (e.g. a rendered '?') should be `NaN` so
 * indices stay aligned. `targetIndex` is the slot to solve (defaults to the first `null`).
 * Returns the integer for the target slot, or `null` if it cannot be determined.
 */
export function solveSeriesSlots(
  slots: readonly (number | null)[],
  targetIndex: number = slots.indexOf(null),
): number | null {
  if (!Number.isInteger(targetIndex) || targetIndex < 0 || targetIndex >= slots.length) return null;

  const known: Array<[number, number]> = [];
  slots.forEach((v, i) => {
    if (i !== targetIndex && typeof v === 'number' && Number.isFinite(v)) known.push([i, v]);
  });
  if (known.length < 2) return null;

  const [i0, v0] = known[0];
  const [i1, v1] = known[1];
  const step = (v1 - v0) / (i1 - i0);

  // Every known slot must agree with the linear rule, otherwise don't guess.
  for (const [i, v] of known) {
    if (Math.abs(v0 + (i - i0) * step - v) > 1e-9) return null;
  }
  return Math.round(v0 + (targetIndex - i0) * step);
}

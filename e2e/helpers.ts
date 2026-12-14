import { type Page, expect } from '@playwright/test';

const APP_URL = process.env.E2E_BASE_URL || 'http://localhost:5173';

/**
 * Set up a fresh profile and navigate to the saga map.
 * Uses icon/ID-based selectors since app defaults to Hebrew (lng: 'he').
 */
export async function setupFreshProfile(page: Page, name = 'TestBot') {
  await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });
  // Wait for app shell to render before clearing state
  await expect(page.locator('button:has(svg.lucide-plus)').first()).toBeVisible({ timeout: 15000 });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });
  // Wait for profile selector to appear after reload
  await expect(page.locator('button:has(svg.lucide-plus)').first()).toBeVisible({ timeout: 15000 });

  // Click "New Player" / "שחקן חדש" — has Plus icon
  const newPlayerBtn = page.locator('button:has(svg.lucide-plus)').first();
  await newPlayerBtn.click();
  // Wait for name input to appear
  await expect(page.locator('input#setup-name')).toBeVisible({ timeout: 5000 });

  // Fill name — input has id="setup-name"
  await page.locator('input#setup-name').fill(name);

  // Submit — button[type="submit"] with text "בוא נתחיל!" / "Let's Start!"
  await page.locator('button[type="submit"]').click();

  // Wait for saga map to fully render (mascot greeting auto-dismisses)
  const n1_1 = page.locator('[data-testid="saga-node-n1_1"]').first();
  await expect(n1_1).toBeVisible({ timeout: 30000 });

  // Verify we're on the saga map — saga nodes are always visible (arcade-button is in hamburger menu)
  const firstNode = page.locator('[data-testid="saga-node-n1_1"]').first();
  await expect(firstNode).toBeVisible({ timeout: 15000 });
  // Verify we're on the saga map — check saga node is visible
  // (arcade-button is inside a hamburger menu, not directly visible)
  await page.waitForTimeout(500);
}

/**
 * Open the hamburger menu on the saga map.
 * Waits for real menu state (aria-expanded + panel visibility) with retries for mobile viewport.
 * No flaky fixed sleeps.
 */
export async function openMenu(page: Page) {
  const menuToggle = page.locator('[data-testid="menu-toggle"]').first();
  await expect(menuToggle).toBeVisible({ timeout: 15000 });

  // Check current state via aria-expanded
  const isExpanded = await menuToggle.getAttribute('aria-expanded');
  if (isExpanded === 'true') {
    // Already open — verify panel is visible
    const menuPanel = page.locator('[data-testid="menu-panel"], [role="menu"], .fixed.inset-0').first();
    await expect(menuPanel).toBeVisible({ timeout: 5000 });
    return;
  }

  // Not open — click and wait for expansion with retry for mobile race conditions
  await expect(async () => {
    await menuToggle.click();
    // Wait for aria-expanded to flip to true
    await expect(menuToggle).toHaveAttribute('aria-expanded', 'true', { timeout: 3000 });
    // And wait for the menu panel to actually render
    const menuPanel = page.locator('[data-testid="menu-panel"], [role="menu"], .fixed.inset-0').first();
    await expect(menuPanel).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 10000, intervals: [200, 300, 500] });
}

/**
 * Set up a fresh profile AND unlock a PRACTICE-type saga node.
 * This injects progress into localStorage so we can test PracticeMode (input-based questions).
 */
export async function setupFreshProfileWithPracticeAccess(page: Page, name = 'TestBot') {
  await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });
  // Wait for app shell to render before clearing state
  await expect(page.locator('button:has(svg.lucide-plus)').first()).toBeVisible({ timeout: 15000 });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });
  // Wait for profile selector to appear after reload
  await expect(page.locator('button:has(svg.lucide-plus)').first()).toBeVisible({ timeout: 15000 });

  // Create profile
  const newPlayerBtn = page.locator('button:has(svg.lucide-plus)').first();
  await newPlayerBtn.click();
  // Wait for name input to appear
  await expect(page.locator('input#setup-name')).toBeVisible({ timeout: 5000 });

  await page.locator('input#setup-name').fill(name);
  await page.locator('button[type="submit"]').click();

  // Wait for saga map to fully render before injecting progress
  const n1_1 = page.locator('[data-testid="saga-node-n1_1"]').first();
  await expect(n1_1).toBeVisible({ timeout: 30000 });

  // Now inject progress to unlock n1_1 (SENSORY - already unlocked) and n1_2 (PRACTICE)
  const progressInjected = await page.evaluate((profileName) => {
    const results: string[] = [];
    const profileRaw = localStorage.getItem('hebrew-math-profiles');
    results.push(`profiles: ${profileRaw ? 'found' : 'not found'}`);
    if (profileRaw) {
      try {
        const profiles = JSON.parse(profileRaw);
        const profileList = Object.values(profiles) as any[];
        results.push(`profile count: ${profileList.length}`);
        const profile = profileList.find(p => p.name === profileName);
        if (profile) {
          results.push(`found profile: ${profile.id}, name: ${profile.name}, age: ${profile.age}`);
          const progressKey = `hebrew_game_saga_progress_v1_${profile.id}`;
          const progress: Record<string, { stars: number; isLocked: boolean; mistakes: number }> = {
            n1_1: { stars: 3, isLocked: false, mistakes: 0 },
            n1_2: { stars: 0, isLocked: false, mistakes: 0 },
            n1_3: { stars: 0, isLocked: false, mistakes: 0 },
            n3_9: { stars: 0, isLocked: false, mistakes: 0 },
          };
          localStorage.setItem(progressKey, JSON.stringify(progress));
          results.push(`injected progress for ${profile.id}`);
        } else {
          results.push(`profile '${profileName}' not found`);
        }
      } catch (e) {
        results.push(`error: ${e}`);
      }
    }
    return results.join('\\n');
  }, name);

  console.log('Progress injection:', progressInjected);

  // Reload to pick up the progress
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);

  // After reload, we're back at profile selection — click the profile button
  const profileBtn = page.locator('button', { hasText: name }).first();
  await expect(profileBtn).toBeVisible({ timeout: 10000 });
  await profileBtn.click();

  // Wait for saga map to fully render (mascot greeting auto-dismisses)
  const n1_1AfterReload = page.locator('[data-testid="saga-node-n1_1"]').first();
  await expect(n1_1AfterReload).toBeVisible({ timeout: 30000 });

  // Verify we're on the saga map — saga nodes are always visible
  const firstNode = page.locator('[data-testid="saga-node-n1_1"]').first();
  await expect(firstNode).toBeVisible({ timeout: 15000 });
  // Verify we're on the saga map
  // (arcade-button is inside a hamburger menu, not directly visible)
  await page.waitForTimeout(500);
}

/**
 * Check if we're on the saga map.
 */
export async function isOnSagaMap(page: Page): Promise<boolean> {
  const node = page.locator('[data-testid="saga-node-n1_1"]').first();
  return await node.isVisible().catch(() => false);
}

export async function gotoSagaMap(page: Page) {
  const firstNode = page.locator('[data-testid="saga-node-n1_1"]').first();
  if (await firstNode.count() > 0) return;
  const mapBtn = page.locator('button').filter({ hasText: /map|home|מפה|בית|Back to Map|חזרה/i }).first();
  if (await mapBtn.count() > 0) {
    await mapBtn.click();
    await page.waitForTimeout(1500);
  }
}

/**
 * Open the arcade mode selector and click the desired mode.
 * Opens the hamburger menu first, then clicks arcade button, then mode.
 */
export async function selectArcadeMode(page: Page, mode: 'zen' | 'classic' | 'blitz' | 'survival' | 'fusion') {
  // Open the hamburger menu first, then click arcade button
  const menuToggle = page.locator('[data-testid="menu-toggle"]').first();
  await expect(menuToggle).toBeVisible({ timeout: 15000 });
  await menuToggle.click();
  // Wait for arcade button to appear in the menu
  const arcadeBtn = page.locator('[data-testid="arcade-button"]').first();
  await expect(arcadeBtn).toBeVisible({ timeout: 10000 });
  await arcadeBtn.click();
  // Wait for mode selector modal to appear
  const btn = page.locator(`[data-testid="arcade-mode-${mode}"]`).first();
  await expect(btn).toBeVisible({ timeout: 15000 });
  await btn.click();
  // Wait for game to start — verify bubbles or game UI appears
  await page.waitForTimeout(2000);
}

/**
 * Click a bubble by coordinate. The header overlay (z-20) intercepts
 * pointer events, so we use force: true or dispatch a click via coordinates.
 */
export async function clickBubble(page: Page, bubbleSelector: string) {
  const bubble = page.locator(bubbleSelector).first();
  const box = await bubble.boundingBox();
  if (!box) return false;
  // Click at the center of the bubble using coordinates (bypasses overlay interception)
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  return true;
}

/**
 * Text of the on-screen bubble-game instruction, bidi isolates stripped and trimmed ('' if none).
 * The one probe for both DOM shapes: PracticeMode renders the instruction inside
 * div[dir] > span.font-mono, while BubbleGameContainer (blitz) puts dir + font-mono on the
 * equation element itself (div[dir=ltr].font-mono), where the span-only probe finds nothing.
 * The second shape only counts when its text has an arithmetic operator, so a score or timer
 * in font-mono is never read as the instruction. Reads without auto-waiting; callers poll.
 */
export async function readInstructionText(page: Page): Promise<string> {
  return await page.evaluate(() => {
    const strip = (s: string | null | undefined) =>
      (s || '').replace(/[\u2066\u2067\u2068\u2069]/g, '').trim();
    const visible = (el: Element | null) => !!el && el.getClientRects().length > 0;
    const span = document.querySelector('div[dir] span.font-mono');
    if (visible(span)) return strip(span!.textContent);
    for (const el of Array.from(document.querySelectorAll('div[dir].font-mono, div[dir] .font-mono'))) {
      if (visible(el) && /[+\-\u2212\u00d7\u00f7*=]/.test(el.textContent || '')) return strip(el.textContent);
    }
    return '';
  });
}

// Pure parser lives in its own Playwright-free module so Vitest can exercise it directly
// (src/__tests__/wordProblemAnswerParser.test.ts); re-exported to keep existing import sites working.
export { parseWordProblemAnswer } from './wordProblemParser';
import { parseWordProblemAnswer } from './wordProblemParser';
export { solveSeriesSlots } from './seriesSolver';
import { solveSeriesSlots } from './seriesSolver';

function parseAnswer(text: string): number | null {
  const bodyText = text.replace(/[⁦⁧⁨⁩]/g, '');
  // Look for arithmetic instruction like "N + N = ?", "? + N = N", "N - ? = N"
  const eqMatch = bodyText.match(/(\d+|\?)\s*([+\-−×÷*])\s*(\d+|\?)\s*=\s*(\d+|\?)/);
  if (!eqMatch) return null;
  const [, left, op, right, result] = eqMatch;
  let answer: number | null = null;
  if (result === '?') {
    const a = parseInt(left!);
    const b = parseInt(right!);
    switch (op) {
      case '+': answer = a + b; break;
      case '-': case '−': answer = a - b; break;
      case '*': case '×': answer = a * b; break;
      case '÷': case '/': answer = Math.floor(a / b); break;
      default: answer = a + b;
    }
  } else if (left === '?') {
    const b = parseInt(right!);
    const r = parseInt(result!);
    switch (op) {
      case '+': answer = r - b; break;
      case '-': case '−': answer = r + b; break;
      case '*': case '×': answer = Math.floor(r / b); break;
      case '÷': case '/': answer = r * b; break;
      default: answer = r - b;
    }
  } else if (right === '?') {
    const a = parseInt(left!);
    const r = parseInt(result!);
    switch (op) {
      case '+': answer = r - a; break;
      case '-': case '−': answer = a - r; break;
      case '*': case '×': answer = Math.floor(r / a); break;
      case '÷': case '/': answer = Math.floor(a / r); break;
      default: answer = r - a;
    }
  }
  return answer;
}

/**
 * Solve a bubble-game problem by reading the instruction and clicking the correct bubble.
 * Uses dispatchEvent for element-targeted clicking, independent of position.
 */
export async function solveBubbleProblem(page: Page): Promise<boolean> {
  // Read the instruction from the shared probe (both DOM shapes), falling back to body text.
  // parseAnswer strips the bidi isolates itself; bodyText strips them for the sensory regex below.
  const instruction = await readInstructionText(page);
  const rawText = instruction || (await page.textContent('body')) || '';
  const bodyText = rawText.replace(/[⁦⁧⁨⁩]/g, '');

  const answer = parseAnswer(bodyText);
  if (answer !== null) {
    // Find a bubble containing the answer number via testid or text filter (no index-based nth).
    // F1.1: Dropped substring aria-label*= clause which over-matches (e.g. "value 1" matches 12, 15, 19).
    // Test-ids are always present on bubbles per EXPANDED_COVERAGE_PLAN.md:401.
    const bubble = page.locator(
      `[data-testid="bubble-${answer}"], [data-testid="fusion-bubble-${answer}"]`
    ).first();
    if (await bubble.count() > 0) {
      await bubble.dispatchEvent('click');
      return true;
    }

    const textBtn = page.locator('button').filter({ hasText: new RegExp(`^\\s*${answer}\\s*$`) }).first();
    if (await textBtn.count() > 0) {
      await textBtn.dispatchEvent('click');
      return true;
    }
  }

  // Sensory: "Pop the bubble with N" or "פוצצו את הבועה שכתוב עליה N"
  const popMatch = bodyText.match(/Pop the bubble with (\d+)|Pop\s+(\d+)|פוצצו\s+את\s+הבועה\s+שכתוב\s+עליה\s+(\d+)/i);
  if (popMatch) {
    const target = popMatch[1] || popMatch[2] || popMatch[3];
    // F1.1: Exact test-id selector only; drop substring aria-label*= which over-matches
    const bubble = page.locator(
      `[data-testid="bubble-${target}"], [data-testid="fusion-bubble-${target}"]`
    ).first();
    if (await bubble.count() > 0) {
      await bubble.dispatchEvent('click');
      return true;
    }

    const textBtn = page.locator('button').filter({ hasText: new RegExp(`^\\s*${target}\\s*$`) }).first();
    if (await textBtn.count() > 0) {
      await textBtn.dispatchEvent('click');
      return true;
    }
  }

  return false;
}

/** Target of a sensory instruction ("Pop the bubble with N" / Hebrew), the same regex solveBubbleProblem uses. */
function parsePopTarget(text: string): number | null {
  const bodyText = text.replace(/[⁦-⁩]/g, '');
  const m = bodyText.match(/Pop the bubble with (\d+)|Pop\s+(\d+)|פוצצו\s+את\s+הבועה\s+שכתוב\s+עליה\s+(\d+)/i);
  return m ? parseInt(m[1] || m[2] || m[3]!, 10) : null;
}

/** Answer for the instruction on screen. Survival opens on sensory levels ("Pop the bubble with 3"), so an
 *  equation-only parse returns null there and reachBoss could never pop a bubble (nightly red since #275). */
export async function readAnswer(page: Page): Promise<number | null> {
  let text = '';
  await expect.poll(async () => (text = await readInstructionText(page))).not.toBe('');
  return parseAnswer(text) ?? parsePopTarget(text);
}

export const bossBubble = (page: Page) =>
  page.getByRole('button', { name: /^Pop boss bubble with value / });

/** Pop correct regular bubbles until the level-3 boss is in the DOM. dispatchEvent hits the element itself:
 *  no viewport, HUD or motion dependency. Each round waits on game state; the 150 ms poll interval is above
 *  ANSWER_LOCK_MS (worldConfig.ts:296), so no pop is swallowed by the answer lock. */
export async function reachBoss(page: Page): Promise<void> {
  await expect(async () => {
    const answer = await readAnswer(page);
    expect(answer).not.toBeNull();
    await page.getByRole('button', { name: `Pop bubble with value ${answer}`, exact: true }).first()
      .dispatchEvent('click', undefined, { timeout: 1000 });
    await expect(bossBubble(page)).toHaveCount(1, { timeout: 300 });
  }).toPass({ timeout: 120_000, intervals: [150] });
}

/** Land gate hit k (1..3) on the boss and wait until the game registered it.
 *  The current instruction is re-read and the boss locator rebuilt on every retry (same pattern as
 *  reachBoss): once a hit is registered the boss's accessible name advances to the next gate answer,
 *  so a locator captured before the first dispatch matches zero elements from then on and every later
 *  attempt would burn the budget on a stale locator even though the hit landed (F1.1).
 *  The retry only dispatches a click when the boss's accessible name (answer) is still the initial
 *  gate-k answer — i.e. the hit has NOT yet registered. Once the answer changes (next gate or boss
 *  popped), the retry stops dispatching and the assertion on problem text passes. */
export async function hitBoss(page: Page, k: 1 | 2 | 3): Promise<void> {
  // updateBossTarget has committed this gate answer (checked once, before any dispatch).
  const initialAnswer = await readAnswer(page);
  expect(initialAnswer).not.toBeNull();
  const initialBoss = page.getByRole('button', { name: `Pop boss bubble with value ${initialAnswer}`, exact: true });
  await expect(initialBoss).toHaveCount(1);
  await expect(async () => {
    // Re-read on each attempt so the locator always targets the boss's *current* accessible name.
    const answer = await readAnswer(page);
    expect(answer).not.toBeNull();
    const boss = page.getByRole('button', { name: `Pop boss bubble with value ${answer}`, exact: true });
    // Only dispatch if the hit has NOT yet registered: the boss's accessible name (answer)
    // is still the initial gate-k answer. Once a hit registers, the name advances to the
    // next gate's answer (or the boss disappears), so a changed answer means success.
    if (answer === initialAnswer) {
      await boss.dispatchEvent('click', undefined, { timeout: 1000 });
    }
    if (k < 3) await expect(page.getByText(`Problem ${k + 1}/3`)).toBeVisible({ timeout: 500 });
    else await expect(page.getByText(/^Problem \d\/3$/)).toHaveCount(0, { timeout: 500 });
  }).toPass({ timeout: 15_000, intervals: [150] });
}

/**
 * Click a saga map node by its flattened index (0-indexed across all units in order).
 * Verifies the node is unlocked before clicking. Use with setupFreshProfileWithPracticeAccess
 * (which unlocks n1_1, n1_2, n1_3, n3_9) to reach a specific node type directly.
 */
export async function enterSagaNode(page: Page, nodeIndex: number) {
  const allNodes = page.locator('[data-testid^="saga-node-"]');
  const totalNodes = await allNodes.count();

  if (nodeIndex >= totalNodes) {
    throw new Error(`Node index ${nodeIndex} out of range (found ${totalNodes} nodes)`);
  }

  const node = allNodes.nth(nodeIndex);
  await node.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);

  const innerDiv = node.locator('div.rounded-full').first();
  const innerClass = await innerDiv.getAttribute('class') || '';
  if (innerClass.includes('grayscale') || innerClass.includes('cursor-not-allowed')) {
    throw new Error(`Node at index ${nodeIndex} is locked`);
  }

  await node.click();
  await page.waitForTimeout(2000);
}

export async function selectPracticeMode(page: Page, mode: 'STANDARD' | 'TIME_ATTACK' | 'SURVIVAL' | 'MEMORY' | 'INVADERS') {
  // Reach the ModeSelectorOverlay: entering a CHALLENGE node WITHOUT config
  // opens PracticeMode with the mode selector (LESSON nodes open LessonModal).
  // n3_9 (CHALLENGE, no config) is unlocked by setupFreshProfileWithPracticeAccess.
  // Regression note 2026-10-07: d757abd (Aug 21) accidentally dropped this entry
  // step from the helper, leaving it clicking mode-card-* while the page was
  // still on the saga map — the 13-night invaders red (nightly rc=2) came from
  // exactly this navigational gap, not from any RTL/app bug.
  await enterSagaNodeById(page, 'n3_9');

  // Wait for the mode selector overlay to render before clicking the mode card
  const modeSelector = page.locator('[data-testid="mode-selector"]').first();
  await expect(modeSelector).toBeVisible({ timeout: 15000 });

  // Click the desired mode card
  const modeCard = page.locator(`[data-testid="mode-card-${mode}"]`).first();
  await expect(modeCard).toBeVisible({ timeout: 10000 });
  await modeCard.click();
  // Wait for game/practice UI to start
  await page.waitForTimeout(2000);
}

export async function solveCurrentProblem(page: Page): Promise<boolean> {
  const bodyText = await page.textContent('body') || '';

  if (bodyText.match(/session complete|Play Again|שחק שוב|Well done|כל הכבוד|סיכום/i)) {
    return false;
  }

  // Comparison question?
  // Buttons have text like "Select >", "Select =", "Select <" - match buttons containing the symbol
  const compareButtons = page.locator('button').filter({ hasText: /[<=>]/ });
  const compareCount = await compareButtons.count();
  if (compareCount >= 3) {
    // Extract numbers from the problem card area, not the whole body
    const mathCard = page.locator('.max-w-md.bg-white.rounded-3xl').first();
    const cardText = await mathCard.textContent() || '';
    const numbers = cardText.match(/\d+/g) || [];
    if (numbers.length >= 2) {
      const num1 = parseInt(numbers[0]!);
      const num2 = parseInt(numbers[1]!);
      let symbol: string;
      if (num1 > num2) symbol = '>';
      else if (num1 < num2) symbol = '<';
      else symbol = '=';
      // Click button containing the symbol (e.g., "Select >")
      await compareButtons.filter({ hasText: symbol }).first().click();
      return true;
    }
  }

  const input = page.locator('[data-testid="math-input"]').first();
  if (await input.count() > 0) {
    const eq1 = bodyText.match(/(\d+)\s*([+\-−×÷*])\s*(\d+)\s*=/);
    if (eq1) {
      const a = parseInt(eq1[1]);
      const op = eq1[2];
      const b = parseInt(eq1[3]);
      let answer: number;
      switch (op) {
        case '+': answer = a + b; break;
        case '-': case '−': answer = a - b; break;
        case '*': case '×': answer = a * b; break;
        case '÷': case '/': answer = Math.floor(a / b); break;
        default: answer = a + b;
      }
      await input.fill(String(answer));
      await page.waitForTimeout(200);
      const checkBtn = page.locator('[data-testid="math-submit"]').first();
      if (await checkBtn.count() > 0) await checkBtn.click();
      else await page.keyboard.press('Enter');
      return true;
    }

    const eqMatch = bodyText.match(/(\d+|\?)\s*([+\-−×÷*])\s*(\d+|\?)\s*=\s*(\d+|\?)/);
    if (eqMatch) {
      const [, left, op, right, result] = eqMatch;
      let answer: number;
      if (result === '?') {
        const a = parseInt(left!), b = parseInt(right!);
        switch (op) {
          case '+': answer = a + b; break;
          case '-': case '−': answer = a - b; break;
          case '*': case '×': answer = a * b; break;
          case '÷': case '/': answer = Math.floor(a / b); break;
          default: answer = a + b;
        }
      } else if (left === '?') {
        const b = parseInt(right!), r = parseInt(result!);
        switch (op) {
          case '+': answer = r - b; break;
          case '-': case '−': answer = r + b; break;
          case '*': case '×': answer = Math.floor(r / b); break;
          case '÷': case '/': answer = r * b; break;
          default: answer = r - b;
        }
      } else if (right === '?') {
        const a = parseInt(left!), r = parseInt(result!);
        switch (op) {
          case '+': answer = r - a; break;
          case '-': case '−': answer = a - r; break;
          case '*': case '×': answer = Math.floor(r / a); break;
          case '÷': case '/': answer = Math.floor(a / r); break;
          default: answer = r - a;
        }
      } else {
        return false;
      }
      await input.fill(String(answer));
      await page.waitForTimeout(200);
      const checkBtn = page.locator('[data-testid="math-submit"]').first();
      if (await checkBtn.count() > 0) await checkBtn.click();
      else await page.keyboard.press('Enter');
      return true;
    }

    // Word problem (WordProblemView): a single <p> story sentence with two embedded
    // numbers, no "N op N =" / "N op N = ?" token, so neither equation parser above
    // matches it. ArithmeticView/SeriesView never render a <p>, so this locator only
    // ever finds the word-problem story. Operation is inferred from EN/HE phrasing
    // keywords (wordProblemTemplates.ts), since the rendered text carries no i18n key.
    const storyP = page.locator('.max-w-md.bg-white.rounded-3xl p').first();
    if (await storyP.count() > 0) {
      const storyText = (await storyP.textContent()) || '';
      const answer = parseWordProblemAnswer(storyText);
      if (answer !== null) {
        await input.fill(String(answer));
        await page.waitForTimeout(200);
        const checkBtn = page.locator('[data-testid="math-submit"]').first();
        if (await checkBtn.count() > 0) await checkBtn.click();
        else await page.keyboard.press('Enter');
        return true;
      }
    }

    // Series pattern: numbers with a missing value (e.g., "14, 15, ?, 17")
    // The MathCard has max-w-md class. The SeriesView inside has numbers in divs.
    // Target the card container to avoid picking up numbers from the UI chrome.
    const mathCard = page.locator('.max-w-md.bg-white.rounded-3xl').first();
    const seriesContainer = mathCard.locator('div[dir="ltr"]').first();
    if (await seriesContainer.count() > 0) {
      // Positional solve: SeriesView renders one direct-child div per slot; the slot holding the
      // input is the missing one (it may be at ANY index, not just the end).
      const slotDivs = seriesContainer.locator(':scope > div');
      const slotCount = await slotDivs.count();
      const slots: (number | null)[] = [];
      let targetIndex = -1;
      for (let i = 0; i < slotCount; i++) {
        const slot = slotDivs.nth(i);
        if (await slot.locator('input, [data-testid="math-input"]').count() > 0) {
          targetIndex = i;
          slots.push(null);
          continue;
        }
        const txt = ((await slot.textContent()) ?? '').trim();
        slots.push(/^-?\d+$/.test(txt) ? parseInt(txt, 10) : NaN);
      }
      if (slots.length >= 3 && targetIndex >= 0) {
        const solved = solveSeriesSlots(slots, targetIndex);
        if (solved !== null) {
          await input.fill(String(solved));
          await page.waitForTimeout(200);
          const submitBtn = page.locator('[data-testid="math-submit"]').first();
          if (await submitBtn.count() > 0) await submitBtn.click();
          else await page.keyboard.press('Enter');
          return true;
        }
      }

      // Fallback: get all divs within the series container and extract unique numbers
      const allDivs = seriesContainer.locator('div');
      const allDivCount = await allDivs.count();
      const rawNumbers: number[] = [];
      for (let i = 0; i < allDivCount; i++) {
        const text = (await allDivs.nth(i).textContent())?.trim() || '';
        if (/^\d+$/.test(text)) {
          rawNumbers.push(parseInt(text));
        }
      }
      // Deduplicate consecutive duplicates (nested divs produce duplicate text)
      const numbers: number[] = [];
      for (const n of rawNumbers) {
        if (numbers.length === 0 || numbers[numbers.length - 1] !== n) {
          numbers.push(n);
        }
      }
      if (numbers.length >= 2) {
        // Calculate step from consecutive numbers
        const diffs: number[] = [];
        for (let i = 1; i < numbers.length; i++) {
          diffs.push(numbers[i] - numbers[i - 1]);
        }
        // Use the most common non-zero diff
        const diffCounts: Record<number, number> = {};
        for (const d of diffs) {
          if (d !== 0) diffCounts[d] = (diffCounts[d] || 0) + 1;
        }
        const sortedDiffs = Object.entries(diffCounts).sort((a, b) => b[1] - a[1]);
        const step = sortedDiffs.length > 0 ? parseInt(sortedDiffs[0][0]) : 1;

        // Find where the gap is larger than step — that's where the missing number is
        let answer = numbers[numbers.length - 1] + step; // default: after last
        for (let i = 1; i < numbers.length; i++) {
          if (numbers[i] - numbers[i - 1] > step) {
            answer = numbers[i - 1] + step;
            break;
          }
        }
        await input.fill(String(answer));
        await page.waitForTimeout(200);
        const checkBtn = page.locator('[data-testid="math-submit"]').first();
        if (await checkBtn.count() > 0) await checkBtn.click();
        else await page.keyboard.press('Enter');
        return true;
      }
    }

    // Fallback: try to parse series from body text (less reliable)
    const allNumbers = bodyText.match(/\d+/g)?.map(Number) || [];
    if (allNumbers.length >= 3) {
      // Try to detect the step from consecutive numbers
      const diffs: number[] = [];
      for (let i = 1; i < allNumbers.length; i++) {
        diffs.push(allNumbers[i] - allNumbers[i - 1]);
      }
      // Use the most common diff
      const diffCounts: Record<number, number> = {};
      for (const d of diffs) diffCounts[d] = (diffCounts[d] || 0) + 1;
      const diff = Object.entries(diffCounts).sort((a, b) => b[1] - a[1])[0][0];
      const step = parseInt(diff);

      // The missing number is between two consecutive numbers where the gap is > step
      let answer = allNumbers[allNumbers.length - 1] + step; // default: after last
      for (let i = 1; i < allNumbers.length; i++) {
        if (allNumbers[i] - allNumbers[i - 1] > step) {
          answer = allNumbers[i - 1] + step;
          break;
        }
      }
      await input.fill(String(answer));
      await page.waitForTimeout(200);
      const checkBtn = page.locator('[data-testid="math-submit"]').first();
      if (await checkBtn.count() > 0) await checkBtn.click();
      else await page.keyboard.press('Enter');
      return true;
    }
  }

  return false;
}

export async function takeScreenshot(page: Page, name: string) {
  await page.screenshot({ path: `e2e/screenshots/${name}.png` });
}
// ─── Phase 1a Helpers ────────────────────────────────────────────────

/**
 * Enter a saga node by its ID (e.g. 'n1_1') using data-testid selector.
 * Verifies the node is unlocked before clicking.
 * Throws if the node is not found or is locked.
 */
export async function enterSagaNodeById(page: Page, nodeId: string): Promise<void> {
  const selector = `[data-testid="saga-node-${nodeId}"]`;
  const node = page.locator(selector).first();
  await expect(node).toBeVisible({ timeout: 10000 });
  await node.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);

  // Check if locked — inner div has grayscale/cursor-not-allowed classes
  const innerDiv = node.locator('div.rounded-full').first();
  const innerClass = await innerDiv.getAttribute('class') || '';
  if (innerClass.includes('grayscale') || innerClass.includes('cursor-not-allowed')) {
    throw new Error(`Saga node ${nodeId} is locked`);
  }

  await node.click();
  await page.waitForTimeout(2000);
}

/**
 * Submit a wrong answer in PracticeMode.
 * Fills math-input with '0' and submits. '0' is wrong for all problem types
 * (arithmetic, series, comparison) in the curriculum.
 *
 * Contract (F1.2): submitWrongAnswer fills and submits immediately and does
 * NOT wait for the wrong-answer feedback flow (the 600 ms ANSWER_LOCK_WRONG_MS
 * lock, src/lib/worldConfig.ts:610) to settle; callers issuing back-to-back
 * submissions must wait for the flow to settle between calls.
 */
export async function submitWrongAnswer(page: Page): Promise<void> {
  const input = page.locator('[data-testid="math-input"]').first();
  await expect(input).toBeVisible({ timeout: 5000 });
  await input.fill('0');

  const submitBtn = page.locator('[data-testid="math-submit"]').first();
  if (await submitBtn.count() > 0) {
    await submitBtn.click();
  } else {
    await page.keyboard.press('Enter');
  }
}

/**
 * Wait until the saga map is visible (saga nodes present).
 * Reusable assertion that we've returned to the saga map.
 */
export async function waitForSagaMap(page: Page): Promise<void> {
  const node = page.locator('[data-testid="saga-node-n1_1"]').first();
  await expect(node).toBeVisible({ timeout: 15000 });
  await page.waitForTimeout(500);
}

/**
 * Read saga progress for a specific node from localStorage.
 * Returns { stars, isLocked, mistakes } or null if not found.
 */
export async function getSagaProgressForNode(
  page: Page,
  profileId: string,
  nodeId: string
): Promise<{ stars: number; isLocked: boolean; mistakes: number } | null> {
  return await page.evaluate(({ profileId, nodeId }) => {
    const raw = localStorage.getItem(`hebrew_game_saga_progress_v1_${profileId}`);
    if (!raw) return null;
    try {
      const progress = JSON.parse(raw);
      return progress[nodeId] ?? null;
    } catch {
      return null;
    }
  }, { profileId, nodeId });
}

/**
 * Read hebrew-math-profiles from localStorage, find a profile by name, return its id.
 * Returns null if profile not found.
 */
export async function getProfileId(page: Page, name: string): Promise<string | null> {
  return await page.evaluate(({ name }) => {
    const raw = localStorage.getItem('hebrew-math-profiles');
    if (!raw) return null;
    try {
      const profiles = Object.values(JSON.parse(raw)) as Array<{ id: string; name: string }>;
      const profile = profiles.find(p => p.name === name);
      return profile ? profile.id : null;
    } catch {
      return null;
    }
  }, { name });
}

/**
 * Inject saga progress into localStorage for a specific profile.
 * Writes the progress map to `hebrew_game_saga_progress_v1_${profileId}`.
 * Used for unit-progression test to set up specific unlock states.
 */
export async function injectSagaProgress(
  page: Page,
  profileId: string,
  progress: Record<string, { stars: number; isLocked: boolean; mistakes: number }>
): Promise<void> {
  await page.evaluate(({ profileId, progress }) => {
    const key = `hebrew_game_saga_progress_v1_${profileId}`;
    localStorage.setItem(key, JSON.stringify(progress));
  }, { profileId, progress });
}

// ─── Phase 2c Helpers ────────────────────────────────────────────────

/**
 * Open the parent gate from the ProfileSelector screen.
 * Clicks the parent-access button, waits for the gate modal, reads the math
 * problem from the DOM, computes the sum, fills the input, and submits.
 * After success, the ParentDashboard is rendered.
 *
 * Prerequisite: the page must be on the ProfileSelector screen (no profile selected).
 * Use `logoutFromSagaMap()` first if currently on the saga map.
 */
export async function openParentGate(page: Page): Promise<void> {
  // parent-access exists only on the ProfileSelector screen (ProfileSelector.tsx); the saga-map
  // hamburger menu has parent-zone-button instead. Callers on the saga map log out first.
  const parentAccessBtn = page.locator('[data-testid="parent-access"]').first();
  await expect(parentAccessBtn).toBeVisible({ timeout: 10000 });
  await parentAccessBtn.click();
  await page.waitForTimeout(800);

  // Wait for parent gate modal to appear
  const gate = page.locator('[data-testid="parent-gate"]').first();
  await expect(gate).toBeVisible({ timeout: 5000 });
  await page.waitForTimeout(300);

  // Read the math problem from the clipboard: "{n1} + {n2} = ?"
  const problemEl = gate.locator('[data-testid="parent-gate-problem"]').first();
  await expect(problemEl).toBeVisible({ timeout: 5000 });
  const problemText = (await problemEl.textContent()) || '';
  const problemMatch = problemText.match(/(\d+)\s*\+\s*(\d+)\s*=\s*\?/);
  if (!problemMatch) {
    throw new Error(`Could not parse parent gate problem from text: "${problemText}"`);
  }

  const n1 = parseInt(problemMatch[1]);
  const n2 = parseInt(problemMatch[2]);
  const sum = n1 + n2;

  console.log(`[ParentGate] Parsed problem: ${n1} + ${n2} = ${sum}`);

  await solveParentGate(page, sum);

  // Verify parent dashboard is now visible
  const dashboard = page.locator('[data-testid="parent-dashboard"]').first();
  await expect(dashboard).toBeVisible({ timeout: 10000 });
}

/**
 * Solve the parent gate via the 3x4 numeric keypad (PG-1 rework, ff272ee).
 * The gate no longer has an input field — digits are tapped as buttons:
 *   parent-gate-key-{1..9}, parent-gate-key-0, parent-gate-key-backspace,
 *   parent-gate-key-submit.
 * Assumes the gate modal is already open and the problem is visible.
 */
export async function solveParentGate(page: Page, answer: number): Promise<void> {
  const gate = page.locator('[data-testid="parent-gate"]').first();
  await expect(gate).toBeVisible({ timeout: 5000 });

  const digits = String(answer).split('');
  for (const d of digits) {
    const key = gate.locator(`[data-testid="parent-gate-key-${d}"]`).first();
    await expect(key).toBeVisible({ timeout: 5000 });
    await key.click();
    await page.waitForTimeout(120);
  }

  const submitBtn = gate.locator('[data-testid="parent-gate-key-submit"]').first();
  await expect(submitBtn).toBeVisible({ timeout: 5000 });
  await submitBtn.click();
  await page.waitForTimeout(1200);
}

// ─── Phase 2a Helpers ────────────────────────────────────────────────

/**
 * Read the arcade best score for a given mode from localStorage.
 * The score is stored inside `hebrew-math-profiles` → profile.arcadeStats[mode].
 * Returns 0 if not set or not found.
 */
export async function getArcadeBestScore(page: Page, mode: string): Promise<number> {
  return await page.evaluate((mode) => {
    const raw = localStorage.getItem('hebrew-math-profiles');
    if (!raw) return 0;
    try {
      const profiles = Object.values(JSON.parse(raw)) as Array<{ arcadeStats?: Record<string, number> }>;
      for (const p of profiles) {
        if (p.arcadeStats && typeof p.arcadeStats[mode] === 'number') {
          return p.arcadeStats[mode];
        }
      }
      return 0;
    } catch {
      return 0;
    }
  }, mode);
}

// ─── Phase 2f Helpers ────────────────────────────────────────────────

/**
 * Open the pet screen from the saga map.
 * Clicks the pet button (data-testid="pet-button") and waits for the pet screen to appear.
 * Prerequisite: the page must be on the saga map with a profile loaded.
 */
export async function openPetScreen(page: Page): Promise<void> {
  const petBtn = page.locator('[data-testid="pet-button"]').first();
  await expect(petBtn).toBeVisible({ timeout: 10000 });
  await petBtn.click();
  await page.waitForTimeout(1500);

  const petScreen = page.locator('[data-testid="pet-screen"]').first();
  await expect(petScreen).toBeVisible({ timeout: 10000 });
  await page.waitForTimeout(500);
}

// ─── Phase 2e Helpers ────────────────────────────────────────────────

/**
 * Toggle the UI language by clicking the language-toggle button.
 * Waits 500ms after clicking for i18next to re-render.
 * Prerequisite: the page must show a data-testid="language-toggle" button
 * (saga map, settings menu, or profile selector).
 */
export async function toggleLanguage(page: Page): Promise<void> {
  // language-toggle lives inside either the saga map hamburger menu or the in-game Settings menu.
  // Try the saga map menu first, then the in-game Settings button.
  const menuToggle = page.locator('[data-testid="menu-toggle"]').first();
  if (await menuToggle.isVisible().catch(() => false)) {
    const isExpanded = await menuToggle.getAttribute('aria-expanded');
    if (isExpanded !== 'true') {
      await menuToggle.click();
      await page.waitForTimeout(500);
    }
  } else {
    // Inside a game — open the Settings menu (gear icon button)
    const settingsBtn = page.locator('button[aria-label*="Settings"], button[aria-label*="הגדרות"]').first();
    if (await settingsBtn.isVisible().catch(() => false)) {
      await settingsBtn.click();
      await page.waitForTimeout(500);
    }
  }
  const toggleBtn = page.locator('[data-testid="language-toggle"]').first();
  await expect(toggleBtn).toBeVisible({ timeout: 10000 });
  await toggleBtn.click();
  await page.waitForTimeout(500);
}

/**
 * Create a fresh profile and unlock an arbitrary set of saga nodes.
 *
 * Unlike setupFreshProfileWithPracticeAccess (which hardcodes n1_1/n1_2/n1_3/n3_9),
 * this helper accepts a list of node IDs to unlock, making it usable for tests
 * that need to access nodes deeper in the saga (subtraction, multiplication,
 * borrowing, division, etc.).
 *
 * @param page   Playwright page
 * @param name   Profile name
 * @param nodeIds Array of saga node IDs to unlock (e.g. ['n1_3', 'n2_4', 'n3_8'])
 */
export async function setupWithUnlockedNodes(
  page: Page,
  name: string,
  nodeIds: string[]
): Promise<void> {
  await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });
  // Wait for app shell to render before clearing state
  await expect(page.locator('button:has(svg.lucide-plus)').first()).toBeVisible({ timeout: 15000 });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });
  // Wait for profile selector to appear after reload
  await expect(page.locator('button:has(svg.lucide-plus)').first()).toBeVisible({ timeout: 15000 });

  // Create profile
  const newPlayerBtn = page.locator('button:has(svg.lucide-plus)').first();
  await newPlayerBtn.click();
  // Wait for name input to appear
  await expect(page.locator('input#setup-name')).toBeVisible({ timeout: 5000 });

  await page.locator('input#setup-name').fill(name);
  await page.locator('button[type="submit"]').click();

  // Wait for saga map to fully render before injecting progress
  const n1_1 = page.locator('[data-testid="saga-node-n1_1"]').first();
  await expect(n1_1).toBeVisible({ timeout: 30000 });

  // Inject progress to unlock the requested nodes
  const progressInjected = await page.evaluate(({ profileName, nodes }) => {
    const results: string[] = [];
    const profileRaw = localStorage.getItem('hebrew-math-profiles');
    results.push(`profiles: ${profileRaw ? 'found' : 'not found'}`);
    if (profileRaw) {
      try {
        const profiles = JSON.parse(profileRaw);
        const profileList = Object.values(profiles) as any[];
        results.push(`profile count: ${profileList.length}`);
        const profile = profileList.find((p) => p.name === profileName);
        if (profile) {
          results.push(`found profile: ${profile.id}, name: ${profile.name}`);
          const progressKey = `hebrew_game_saga_progress_v1_${profile.id}`;
          const progress: Record<string, { stars: number; isLocked: boolean; mistakes: number }> = {};
          // Always include n1_1 as completed (entry point)
          progress.n1_1 = { stars: 3, isLocked: false, mistakes: 0 };
          for (const nodeId of nodes) {
            progress[nodeId] = { stars: 0, isLocked: false, mistakes: 0 };
          }
          localStorage.setItem(progressKey, JSON.stringify(progress));
          results.push(`injected progress for ${profile.id} with nodes: ${nodes.join(', ')}`);
        } else {
          results.push(`profile '${profileName}' not found`);
        }
      } catch (e) {
        results.push(`error: ${e}`);
      }
    }
    return results.join('\n');
  }, { profileName: name, nodes: nodeIds });

  console.log('Progress injection:', progressInjected);

  // Reload to pick up the progress
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);

  // After reload, we're back at profile selection — click the profile button
  const profileBtn = page.locator('button', { hasText: name }).first();
  await expect(profileBtn).toBeVisible({ timeout: 10000 });
  await profileBtn.click();

  // Wait for saga map to fully render
  const n1_1AfterReload = page.locator('[data-testid="saga-node-n1_1"]').first();
  await expect(n1_1AfterReload).toBeVisible({ timeout: 30000 });
  await page.waitForTimeout(500);
}

/**
 * Log out from the saga map to the ProfileSelector screen: open the hamburger menu, click
 * the logout item (data-testid="menu-logout", SagaMap.tsx), and wait until the selector's
 * parent-access button is on screen.
 */
/**
 * Open the parent dashboard from the saga map: hamburger menu → parent-zone-button → parent gate,
 * solve the clipboard sum on the real keypad, wait for the dashboard.
 * [data-testid="parent-access"] only exists on the profile-select screen; use openParentGate there.
 * Prerequisite: the saga map is showing with a profile loaded.
 */
export async function openParentDashboardFromMap(page: Page): Promise<void> {
  await openMenu(page);

  const parentZoneBtn = page.getByTestId('parent-zone-button').first();
  await expect(parentZoneBtn).toBeVisible({ timeout: 15000 });
  await parentZoneBtn.click();

  const gate = page.getByTestId('parent-gate').first();
  await expect(gate).toBeVisible({ timeout: 5000 });

  const problemEl = gate.getByTestId('parent-gate-problem').first();
  await expect(problemEl).toBeVisible({ timeout: 5000 });
  const problemText = (await problemEl.textContent()) || '';
  const problemMatch = problemText.match(/(\d+)\s*\+\s*(\d+)\s*=\s*\?/);
  if (!problemMatch) {
    throw new Error(`Unexpected parent gate problem: "${problemText}"`);
  }
  await solveParentGate(page, parseInt(problemMatch[1]!, 10) + parseInt(problemMatch[2]!, 10));

  await expect(page.getByTestId('parent-dashboard')).toBeVisible({ timeout: 15000 });
}

export async function logoutFromSagaMap(page: Page): Promise<void> {
  await openMenu(page);
  const logoutBtn = page.getByTestId('menu-logout');
  await expect(logoutBtn).toBeVisible({ timeout: 10000 });
  await logoutBtn.click();
  await expect(page.locator('[data-testid="parent-access"]').first()).toBeVisible({ timeout: 10000 });
}

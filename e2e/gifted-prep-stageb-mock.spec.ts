import { test, expect, type Page } from '@playwright/test';

const APP_URL = process.env.E2E_BASE_URL || 'http://localhost:5173';

/** Stage-B sections in test order, with their Hebrew names (he.json prep.sections). */
const SECTIONS = [
    { key: 'verbal', name: 'חשיבה מילולית' },
    { key: 'quant', name: 'חשיבה כמותית' },
    { key: 'figural', name: 'חשיבה צורנית' },
] as const;
const FORBIDDEN = ['מחוננים', 'אחוזון', 'נכשל'];

/** The section whose header reads "{name} · {n}/{count}" (n is 1-based). */
const sectionNo = (page: Page, n: number) =>
    page.getByTestId('prep-mockb-section').filter({ hasText: new RegExp(`·\\s*${n}/\\d+`) });

/**
 * Seconds left on the running section clock. The clock runs at 1x real time after install, so require two
 * consecutive running m:ss reads at most one 1 Hz tick apart (same pattern as gifted-prep-mock.spec.ts) before
 * trusting a value; a stale read (section not mounted yet) is never used to compute the jump.
 */
async function stableSecondsLeft(page: Page): Promise<number> {
    let stable = 0;
    let previousSeconds: number | null = null;
    await expect.poll(async () => {
        const text = ((await page.getByTestId('prep-timer').textContent({ timeout: 500 }).catch(() => '')) ?? '').trim();
        const match = text.match(/^(\d+):(\d{2})$/);
        const seconds = match ? Number(match[1]) * 60 + Number(match[2]) : 0;
        const isRunning = !!match && seconds > 0;
        if (isRunning && previousSeconds !== null && previousSeconds >= seconds && previousSeconds - seconds <= 1) {
            stable = seconds;
            return true;
        }
        previousSeconds = isRunning ? seconds : null;
        return false;
    }, {
        message: 'prep-timer should settle on two consecutive running m:ss reads a 1 Hz tick apart',
        timeout: 10_000,
        intervals: [100, 100, 100],
    }).toBe(true);
    return stable;
}

/**
 * Q1 (ADR 2026-12-gifted-prep-stage-b §3, §10), Playwright clock API, no real waits:
 * hub -> strategy cards (first Stage-B mock only) -> Stage-B mock intro -> for each section: untimed example, skip and return inside the section, then the
 * section's time runs out and the next section opens at once with no way back -> results count the blanks.
 */
test('stage-B mock: expiry advances the section, no back navigation, blanks counted', async ({ page }) => {
    await page.clock.install();
    await page.goto(APP_URL, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => {
        const now = Date.now();
        localStorage.clear();
        localStorage.setItem('i18nextLng', 'he');
        localStorage.setItem('hebrew-math-profiles', JSON.stringify([{
            id: 'mock-kid', name: 'MockKid', age: 7, avatarId: '🦊', mascotId: 'owl', themeId: 'default',
            createdAt: now, lastPlayedAt: now, settings: { musicVolume: 0.5, sfxVolume: 0.5, isMuted: true },
            streak: 0, giftedPrepEnabled: true,
        }]));
    });
    await page.reload();
    await page.getByText('MockKid').first().click();
    await page.getByTestId('prep-tile').click();
    await page.getByTestId('prep-mock-b').click();

    // A fresh profile sees the strategy cards once before the first Stage-B mock (ADR §8, B7b).
    await expect(page.getByTestId('prep-strategy-sheet')).toBeVisible();
    await page.getByTestId('prep-strategy-close').click();
    await expect(page.getByTestId('prep-strategy-sheet')).toHaveCount(0);
    await expect(page.getByTestId('prep-mockb-intro')).toBeVisible();
    await page.getByTestId('prep-mockb-begin').click();

    const totals: number[] = [];
    for (let part = 0; part < SECTIONS.length; part++) {
        const { name } = SECTIONS[part];
        // Wait for the transition the previous fastForward triggered (or the mock start): this section's example.
        const section = sectionNo(page, part + 1);
        await expect(section.getByTestId('prep-mockb-example-badge')).toBeVisible({ timeout: 10_000 });
        await expect(section).toContainText(name);

        // No back navigation across sections: earlier headers are gone and nothing links back to them.
        for (let earlier = 0; earlier < part; earlier++) {
            await expect(sectionNo(page, earlier + 1)).toHaveCount(0);
            await expect(page.getByTestId('prep-mockb-section')).not.toContainText(SECTIONS[earlier].name);
            await expect(page.getByRole('button', { name: SECTIONS[earlier].name })).toHaveCount(0);
        }
        await expect(page.getByTestId('prep-screen').getByRole('link')).toHaveCount(0);

        // Untimed example: answer, see the explanation, then start the section.
        await expect(page.getByTestId('prep-timer')).toHaveCount(0);
        await page.getByTestId('prep-option-0').click();
        await expect(page.getByTestId('prep-mockb-explanation')).toBeVisible();
        await page.getByTestId('prep-mockb-start').click();

        // Free skip and return inside the section: jump to item 3, answer, come back to item 1, answer.
        const strip = page.getByTestId('prep-mockb-strip');
        await expect(strip).toHaveAttribute('dir', 'rtl');
        totals.push(await strip.getByRole('button').count());
        await page.getByTestId('prep-mockb-nav-2').click();
        await page.getByTestId('prep-option-0').click();
        await page.getByTestId('prep-mockb-nav-0').click();
        await page.getByTestId('prep-option-1').click();
        await expect(page.getByTestId('prep-mockb-nav-0')).toHaveAttribute('data-answered', 'true');
        await expect(page.getByTestId('prep-mockb-nav-1')).toHaveAttribute('data-answered', 'false');
        await expect(page.getByTestId('prep-mockb-nav-2')).toHaveAttribute('data-answered', 'true');
        // On item 1 "previous" stays inside the section: it is disabled, never a way into the last section.
        await expect(page.getByTestId('prep-mockb-prev')).toBeDisabled();

        // Let this section's time run out.
        const left = await stableSecondsLeft(page);
        await page.clock.fastForward(left * 1000 + 2000);
    }

    const results = page.getByTestId('prep-mockb-results');
    await expect(results).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('prep-mockb-section')).toHaveCount(0);
    for (let part = 0; part < SECTIONS.length; part++) {
        const { key, name } = SECTIONS[part];
        const card = page.getByTestId(`prep-mockb-result-${key}`);
        await expect(card).toContainText(name);
        // two answered, the rest left blank: "ענית על 2 מתוך {total}, נכון: …"
        await expect(card).toContainText(`ענית על 2 מתוך ${totals[part]},`);
    }
    await expect(page.getByTestId('prep-mockb-tip')).toBeVisible();

    const body = await page.locator('body').innerText();
    for (const word of FORBIDDEN) expect(body).not.toContain(word);
});

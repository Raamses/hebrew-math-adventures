import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { PrepProgressProvider, usePrepProgress } from '../context/PrepProgressContext';
import { PrepHub } from '../components/PrepHub';
import { StrategyCards, type StrategyCardKey } from '../components/StrategyCards';
import { SECTION_ORDER } from '../engine/sections';
import { emptyPrepProgress, loadPrepProgress, savePrepProgress } from '../engine/storage';
import he from '@/i18n/locales/he.json';
import en from '@/i18n/locales/en.json';

const { flags } = vi.hoisted(() => ({ flags: { noStageB: false } }));
// Lets one test simulate "no Stage-B content" while the others use the real builders.
vi.mock('../engine/sections', async importOriginal => {
    const real = await importOriginal<typeof import('../engine/sections')>();
    return {
        ...real,
        getSectionBuilder: (s: Parameters<typeof real.getSectionBuilder>[0]) =>
            (flags.noStageB && real.STAGE_B_ORDER.includes(s) ? undefined : real.getSectionBuilder(s)),
    };
});

const KID = 'strategy-kid';
const wrapper = ({ children }: { children: ReactNode }) => <PrepProgressProvider profileId={KID}>{children}</PrepProgressProvider>;
const tid = (id: string) => screen.getByTestId(id);
const none = (id: string) => expect(screen.queryByTestId(id)).toBeNull();
const fill = (s: string, vars: Readonly<Record<string, string | number>>) =>
    Object.entries(vars).reduce((out, [k, v]) => out.replace(`{{${k}}}`, String(v)), s);
const FORBIDDEN = ['מחוננים', 'gifted', 'אחוזון', 'percentile', 'נכשל', 'עובר', 'pass', 'fail', 'ציון', 'rank'];
const HE = he.prep.strategy;
/** ADR stage-b §8 order: eliminate, skip, grid, no blank. */
const STRATEGY_CARDS: readonly StrategyCardKey[] = ['eliminate', 'skip', 'grid', 'noBlank'];
const renderHub = () => render(<PrepHub onBack={vi.fn()} onLearn={vi.fn()} onMock={vi.fn()} onMockB={vi.fn()} />, { wrapper });

/** Every leaf path of a JSON tree, e.g. "cards.grid.title". */
function keyPaths(node: unknown, prefix = ''): string[] {
    if (typeof node !== 'object' || node === null) return [prefix];
    return Object.entries(node).flatMap(([k, v]) => keyPaths(v, prefix ? `${prefix}.${k}` : k)).sort();
}

/** Every string value of a JSON tree. */
function strings(node: unknown): string[] {
    if (typeof node === 'string') return [node];
    if (typeof node !== 'object' || node === null) return [];
    return Object.values(node).flatMap(strings);
}

const expectChildSafe = (text: string) => {
    for (const word of FORBIDDEN) expect(text.toLowerCase()).not.toContain(word);
};

describe('PrepHub strategy button', () => {
    afterEach(() => { flags.noStageB = false; });

    it('sits inside the Stage-B track with its label and hint; the sheet starts closed', () => {
        renderHub();
        const open = within(tid('prep-stage-b')).getByTestId('prep-strategy-open');
        expect(open.textContent).toContain(HE.hubButton);
        expect(open.textContent).toContain(HE.hubHint);
        none('prep-strategy-sheet');
        // the rest of the hub is untouched
        ['prep-mock', 'prep-mock-b', 'prep-niqqud-toggle', 'prep-read-aloud-toggle'].forEach(id => expect(tid(id)).toBeTruthy());
    });

    it('hides with the Stage-B track when no Stage-B section has content', () => {
        flags.noStageB = true;
        renderHub();
        ['prep-stage-b', 'prep-strategy-open'].forEach(none);
        expect(tid('prep-mock')).toBeTruthy();
    });
});

describe('StrategyCards sheet', () => {
    it('opens from the hub, steps through all 4 cards in Hebrew, and closes', () => {
        renderHub();
        fireEvent.click(tid('prep-strategy-open'));

        const sheet = screen.getByRole('dialog');
        expect(sheet).toBe(tid('prep-strategy-sheet'));
        expect(sheet.getAttribute('aria-modal')).toBe('true');
        expect(sheet.getAttribute('dir')).toBe('rtl');
        const titleId = sheet.getAttribute('aria-labelledby') ?? '';
        expect(document.getElementById(titleId)?.textContent).toBe(HE.title);
        expect(sheet.textContent).toContain(HE.intro);
        expect(tid('prep-strategy-prev').hasAttribute('disabled')).toBe(true);

        STRATEGY_CARDS.forEach((key, i) => {
            const card = tid('prep-strategy-card');
            expect(card.getAttribute('data-card')).toBe(key);
            expect(card.textContent).toContain(fill(HE.step, { n: i + 1, total: 4 }));
            expect(tid('prep-strategy-card-title').textContent).toBe(HE.cards[key].title);
            expect(card.textContent).toContain(HE.cards[key].body);
            expect(card.textContent).toContain(HE.cards[key].example);
            expect(tid(`prep-strategy-step-${i}`).getAttribute('aria-current')).toBe('step');
            expect(tid(`prep-strategy-step-${i}`).getAttribute('aria-label')).toBe(fill(HE.stepLabel, { n: i + 1, title: HE.cards[key].title }));
            expectChildSafe(sheet.textContent ?? '');
            if (i < 3) fireEvent.click(tid('prep-strategy-next'));
        });

        // last card: no next, a primary "done" instead; previous walks back
        none('prep-strategy-next');
        expect(tid('prep-strategy-done').textContent).toBe(HE.done);
        fireEvent.click(tid('prep-strategy-prev'));
        expect(tid('prep-strategy-card').getAttribute('data-card')).toBe('grid');

        // step pills jump straight to a card
        fireEvent.click(tid('prep-strategy-step-0'));
        expect(tid('prep-strategy-card').getAttribute('data-card')).toBe('eliminate');

        fireEvent.click(tid('prep-strategy-close'));
        none('prep-strategy-sheet');
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(tid('prep-strategy-open')).toBeTruthy();
    });

    it('done on the last card closes the hub sheet when no onDone is given', () => {
        renderHub();
        fireEvent.click(tid('prep-strategy-open'));
        fireEvent.click(tid('prep-strategy-step-3'));
        fireEvent.click(tid('prep-strategy-done'));
        none('prep-strategy-sheet');
    });

    it('standalone: onDone + primaryLabel drive the last card; Escape calls onClose', () => {
        const [onClose, onDone] = [vi.fn(), vi.fn()];
        render(<StrategyCards onClose={onClose} onDone={onDone} primaryLabel="LABEL" />);
        for (let i = 0; i < 3; i++) fireEvent.click(tid('prep-strategy-next'));
        expect(tid('prep-strategy-done').textContent).toBe('LABEL');
        fireEvent.click(tid('prep-strategy-done'));
        expect([onDone.mock.calls.length, onClose.mock.calls.length]).toEqual([1, 0]);
        fireEvent.keyDown(tid('prep-strategy-sheet'), { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(1);
    });
});

/** Shows what a freshly mounted provider read from storage. */
function SeenProbe() {
    return <span data-testid="seen-probe">{String(usePrepProgress().strategySeen)}</span>;
}

describe('hub sheet persists strategySeen (first mock skips the gate)', () => {
    beforeEach(() => localStorage.clear());

    it.each([
        { via: 'close', ids: ['prep-strategy-close'] },
        { via: 'done', ids: ['prep-strategy-step-3', 'prep-strategy-done'] },
    ])('dismissing via $via marks it seen, immediately and after a remount', ({ ids }) => {
        savePrepProgress(KID, { ...emptyPrepProgress(), niqqud: false });
        const hub = () => render(<><PrepHub onBack={vi.fn()} onLearn={vi.fn()} onMock={vi.fn()} onMockB={vi.fn()} /><SeenProbe /></>, { wrapper });
        const { unmount } = hub();
        expect(tid('seen-probe').textContent).toBe('false');
        expect(tid('prep-strategy-open').textContent).toContain('איך פותרים בחכמה?');
        fireEvent.click(tid('prep-strategy-open'));
        // opening alone does not count
        expect(loadPrepProgress(KID).strategySeen).toBeUndefined();
        ids.forEach(id => fireEvent.click(tid(id)));
        none('prep-strategy-sheet');
        expect(loadPrepProgress(KID).strategySeen).toBe(true);
        expect(tid('seen-probe').textContent).toBe('true');
        // Stage-A hub and the other stored settings are untouched
        expect(loadPrepProgress(KID).niqqud).toBe(false);
        expect(tid('prep-niqqud-toggle').getAttribute('aria-checked')).toBe('false');
        [...SECTION_ORDER.map(s => `prep-learn-${s}`), 'prep-mock', 'prep-read-aloud-toggle'].forEach(id => expect(tid(id)).toBeTruthy());
        unmount();
        hub();
        expect(loadPrepProgress(KID).strategySeen).toBe(true);
        expect(tid('seen-probe').textContent).toBe('true');
        none('prep-strategy-sheet');
    });
});

describe('prep.strategy locale keys', () => {
    it('he.json and en.json have identical keys, all non-empty, with all 4 cards', () => {
        expect(keyPaths(en.prep.strategy)).toEqual(keyPaths(he.prep.strategy));
        expect(Object.keys(he.prep.strategy.cards)).toEqual([...STRATEGY_CARDS]);
        for (const s of [...strings(he.prep.strategy), ...strings(en.prep.strategy)]) expect(s.trim()).not.toBe('');
    });

    it('contains no forbidden words in either language', () => {
        for (const s of [...strings(he.prep.strategy), ...strings(en.prep.strategy)]) expectChildSafe(s);
    });
});

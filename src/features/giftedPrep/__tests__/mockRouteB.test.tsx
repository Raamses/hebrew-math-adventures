import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { PrepProgressProvider } from '../context/PrepProgressContext';
import { PrepHub } from '../components/PrepHub';
import { MockRoute } from '../components/MockRoute';
import { emptyPrepProgress, loadPrepProgress, savePrepProgress } from '../engine/storage';
import { MOCK_PLAN_B } from '../engine/mockB';
import he from '@/i18n/locales/he.json';

const { logEvent, flags } = vi.hoisted(() => ({
    logEvent: vi.fn<(name: string, params?: object) => void>(),
    flags: { noStageB: false },
}));
vi.mock('@/hooks/useAnalytics', () => ({ useAnalytics: () => ({ logEvent }) }));
// Lets one test simulate "no Stage-B content" without touching the real builders the flow tests use.
vi.mock('../engine/sections', async importOriginal => {
    const real = await importOriginal<typeof import('../engine/sections')>();
    return {
        ...real,
        getSectionBuilder: (s: Parameters<typeof real.getSectionBuilder>[0]) =>
            (flags.noStageB && real.STAGE_B_ORDER.includes(s) ? undefined : real.getSectionBuilder(s)),
    };
});

const KID = 'mockb-route-kid';
const wrapper = ({ children }: { children: ReactNode }) => <PrepProgressProvider profileId={KID}>{children}</PrepProgressProvider>;
const tid = (id: string) => screen.getByTestId(id);
const none = (id: string) => expect(screen.queryByTestId(id)).toBeNull();
const clicks = (...ids: string[]) => ids.forEach(id => fireEvent.click(tid(id)));
const tick = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const fill = (s: string, vars: Readonly<Record<string, string | number>>) =>
    Object.entries(vars).reduce((out, [k, v]) => out.replace(`{{${k}}}`, String(v)), s);
const SECONDS = Object.fromEntries(MOCK_PLAN_B.map(p => [p.section, p.seconds]));
const NAMES = he.prep.sections;
const FORBIDDEN = ['מחוננים', 'gifted', 'אחוזון', 'percentile', 'נכשל', 'עובר', 'pass', 'fail', 'ציון', 'rank'];

/** The open section's header names this section only; no button anywhere leads to an earlier one. */
function expectOnlySection(name: string, earlier: readonly string[]) {
    const section = tid('prep-mockb-section');
    expect(section.textContent).toContain(name);
    for (const old of earlier) {
        expect(section.textContent).not.toContain(old);
        expect(screen.queryAllByRole('button').some(b => (b.textContent ?? '').includes(old) || (b.getAttribute('aria-label') ?? '').includes(old))).toBe(false);
    }
    expect(screen.queryAllByRole('link')).toHaveLength(0);
}

describe('PrepHub Stage-B mock button', () => {
    afterEach(() => { flags.noStageB = false; });
    it('sits inside the Stage-B track and calls onMockB; Stage-A mock is unchanged', () => {
        const [onMock, onMockB] = [vi.fn(), vi.fn()];
        render(<PrepHub onBack={vi.fn()} onLearn={vi.fn()} onMock={onMock} onMockB={onMockB} />, { wrapper });
        const button = within(tid('prep-stage-b')).getByTestId('prep-mock-b');
        expect(button.textContent).toContain(he.prep.mockB.hubButton);
        expect(button.textContent).toContain(he.prep.mockB.hubHint);
        fireEvent.click(button);
        expect([onMockB.mock.calls.length, onMock.mock.calls.length]).toEqual([1, 0]);
        expect(within(tid('prep-stage-b')).queryByTestId('prep-mock')).toBeNull();
        clicks('prep-mock');
        expect([onMockB.mock.calls.length, onMock.mock.calls.length]).toEqual([1, 1]);
    });
    it('is disabled without a handler', () => {
        render(<PrepHub onBack={vi.fn()} onLearn={vi.fn()} onMock={vi.fn()} />, { wrapper });
        expect(tid('prep-mock-b').hasAttribute('disabled')).toBe(true);
    });
    it('hides with the Stage-B track when no Stage-B section has content', () => {
        flags.noStageB = true;
        render(<PrepHub onBack={vi.fn()} onLearn={vi.fn()} onMock={vi.fn()} onMockB={vi.fn()} />, { wrapper });
        ['prep-stage-b', 'prep-mock-b'].forEach(none);
        expect(tid('prep-mock')).toBeTruthy();
    });
});

describe('MockRoute track="stageB"', () => {
    // strategy cards already seen, so these flows start at the intro (the first-mock gate is in strategyGate.test.tsx)
    beforeEach(() => {
        localStorage.clear();
        savePrepProgress(KID, { ...emptyPrepProgress(), strategySeen: true });
        logEvent.mockClear();
        vi.useFakeTimers();
    });
    afterEach(() => { vi.useRealTimers(); flags.noStageB = false; });

    it('intro → three sections, forward only → results with time used; stores one schema-v1 mock', () => {
        const [onAgain, onExit] = [vi.fn(), vi.fn()];
        render(<MockRoute track="stageB" onAgain={onAgain} onExit={onExit} />, { wrapper });

        // intro lists the three sections in plan order, with minutes from the plan
        expect(tid('prep-mockb-intro').textContent).toContain(he.prep.mockB.introTitle);
        for (const s of ['verbal', 'quant', 'figural'] as const) {
            expect(tid(`prep-mockb-intro-${s}`).textContent).toContain(NAMES[s]);
            expect(tid(`prep-mockb-intro-${s}`).textContent).toContain(`· ${SECONDS[s] / 60} `);
        }
        clicks('prep-mockb-begin');
        none('prep-mockb-intro');

        // section 1 (verbal): example, start, answer item 1, then the clock runs out
        expect(tid('prep-mockb-example-badge')).toBeTruthy();
        expectOnlySection(NAMES.verbal, []);
        clicks('prep-option-0');
        expect(tid('prep-mockb-explanation')).toBeTruthy();
        clicks('prep-mockb-start', 'prep-option-0');
        tick(SECONDS.verbal * 1000 + 1000);

        // expiry opens section 2's example at once; verbal is gone and unreachable
        expect(tid('prep-mockb-example-badge')).toBeTruthy();
        none('prep-mockb-strip');
        expectOnlySection(NAMES.quant, [NAMES.verbal]);

        // section 2 (quant): answer item 1, finish early with blanks after 65 s
        clicks('prep-option-0', 'prep-mockb-start', 'prep-option-0');
        expect(tid('prep-mockb-prev').hasAttribute('disabled')).toBe(true);
        tick(65_000);
        clicks('prep-mockb-finish', 'prep-mockb-finish-anyway');

        // section 3 (figural): nothing answered, expires
        expectOnlySection(NAMES.figural, [NAMES.verbal, NAMES.quant]);
        clicks('prep-option-0', 'prep-mockb-start');
        tick(SECONDS.figural * 1000 + 1000);

        // results
        const results = tid('prep-mockb-results');
        expect(results.textContent).toContain(he.prep.mockB.resultsTitle);
        none('prep-mockb-section');
        const stored = loadPrepProgress(KID);
        expect([stored.schemaVersion, stored.mocks.length]).toEqual([1, 1]);
        const sections = stored.mocks[0].sections;
        expect(Object.keys(sections)).toEqual(['verbal', 'quant', 'figural']);
        const answered = { verbal: 1, quant: 1, figural: 0 } as const;
        const used = { verbal: '7:00', quant: '1:05', figural: '7:00' } as const;
        for (const s of ['verbal', 'quant', 'figural'] as const) {
            const r = sections[s]!;
            expect(Object.keys(r).sort()).toEqual(['answered', 'correct', 'total']);
            expect(r.answered).toBe(answered[s]);
            expect(r.correct).toBeLessThanOrEqual(r.answered);
            expect(tid(`prep-mockb-result-${s}`).textContent).toContain(NAMES[s]);
            expect(tid(`prep-mockb-answered-${s}`).textContent).toBe(fill(he.prep.mockB.answered, { answered: r.answered, total: r.total, correct: r.correct }));
            const [m, sec] = used[s].split(':');
            const time = tid(`prep-mockb-time-${s}`);
            expect(time.textContent).toBe(fill(he.prep.mockB.timeUsed, { min: `⁦${m}`, sec: `${sec}⁩` }));
            expect(time.querySelector('[dir="ltr"]')?.textContent).toBe(`⁦${used[s]}⁩`);
        }
        expect(JSON.stringify(stored.mocks)).not.toContain('usedSeconds');
        expect(tid('prep-mockb-tip').textContent).toBe(he.prep.mockB.tip);
        for (const word of FORBIDDEN) expect(results.textContent?.toLowerCase()).not.toContain(word);

        // one session start, one session end, both for the mock
        const ends = logEvent.mock.calls.filter(([name]) => name === 'prep_session_end');
        expect(ends).toHaveLength(1);
        expect(ends[0][1]).toMatchObject({ prep_mode: 'mock', section: 'verbal+quant+figural' });

        clicks('prep-mockb-again');
        clicks('prep-mockb-home');
        expect([onAgain.mock.calls.length, onExit.mock.calls.length]).toEqual([1, 1]);
    });

    it('back on the intro exits without starting or storing anything', () => {
        const onExit = vi.fn();
        render(<MockRoute track="stageB" onAgain={vi.fn()} onExit={onExit} />, { wrapper });
        clicks('prep-mockb-back');
        expect(onExit).toHaveBeenCalledTimes(1);
        expect(loadPrepProgress(KID).mocks).toHaveLength(0);
    });

    it('begin with no Stage-B content exits without opening a section or storing a mock', () => {
        flags.noStageB = true;
        const onExit = vi.fn();
        render(<MockRoute track="stageB" onAgain={vi.fn()} onExit={onExit} />, { wrapper });
        clicks('prep-mockb-begin');
        expect(onExit).toHaveBeenCalledTimes(1);
        none('prep-mockb-section');
        expect(loadPrepProgress(KID).mocks).toHaveLength(0);
    });

    it('default track is Stage A', () => {
        render(<MockRoute onAgain={vi.fn()} onExit={vi.fn()} />, { wrapper });
        expect(tid('prep-mock-intro')).toBeTruthy();
        none('prep-mockb-intro');
    });
});

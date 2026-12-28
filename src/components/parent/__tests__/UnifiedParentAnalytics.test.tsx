// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18n from '../../../i18n';
import { ParentDashboard } from '../ParentDashboard';
import { buildWeeklyParentSummary, type SummaryTranslate } from '../../../lib/weeklySummary';
import { emptyPrepProgress, prepStorageKey, recordAttempt, recordMock, savePrepProgress } from '../../../features/giftedPrep/engine/storage';
import type { PrepProgressState } from '../../../features/giftedPrep/types';
import type { SessionRecord } from '../../../types/analytics';
import type { SkillStats, UserCapabilityProfile } from '../../../types/progress';
import type { UserProfile } from '../../../types/user';

let mockProfiles: UserProfile[] = [];
let mockCurrentId = '';
vi.mock('../../../context/ProfileContext', () => ({
    useProfile: () => ({
        profile: mockProfiles.find(p => p.id === mockCurrentId) ?? mockProfiles[0],
        allProfiles: mockProfiles,
        switchProfile: (id: string) => { mockCurrentId = id; },
    }),
}));
vi.mock('../PostcardHub', () => ({ PostcardHub: () => <div /> }));
vi.mock('../ParentGamesHub', () => ({ ParentGamesHub: () => <div /> }));
vi.mock('../ProfileManager', () => ({ ProfileManager: () => <div /> }));

const TODAY = '2026-03-10';
const FORBIDDEN = ['מחוננ', 'gifted', 'אחוזון'];

function session(overrides: Partial<SessionRecord> = {}): SessionRecord {
    return { date: TODAY, durationSec: 600, correct: 8, attempts: 10, skillFocus: 'addition_simple', gameMode: 'practice', ...overrides };
}

function profile(id: string, extra: Partial<UserProfile> = {}): UserProfile {
    return {
        id, name: id, age: 7, avatarId: '🦉', mascotId: 'owl', themeId: 'default', createdAt: 1, lastPlayedAt: 2,
        streak: 0, unlockedBadges: [], settings: { musicVolume: 0.8, sfxVolume: 0.8, isMuted: false }, sessionHistory: [], ...extra,
    };
}

function prepState(): PrepProgressState {
    const withMock = recordMock(emptyPrepProgress(), { at: 5, sections: { math: { answered: 5, correct: 4, total: 5 } } });
    return recordAttempt(withMock, { itemId: 'q1', section: 'math', skill: 'missing-number', correct: false, ms: 4000, at: 6 });
}

const assertClean = (text: string): void => {
    expect(text).not.toContain('NaN');
    FORBIDDEN.forEach(w => expect(text).not.toContain(w));
};

let prevLanguage = 'he';
const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
beforeAll(async () => {
    prevLanguage = i18n.language;
    await i18n.changeLanguage('he');
});
afterAll(async () => {
    await i18n.changeLanguage(prevLanguage);
});
afterEach(() => {
    cleanup();
    localStorage.clear();
    mockProfiles = [];
    mockCurrentId = '';
    if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard);
    else Reflect.deleteProperty(navigator, 'clipboard');
});

async function openGoalsTab(): Promise<ReturnType<typeof userEvent.setup>> {
    const user = userEvent.setup();
    render(<ParentDashboard onExit={() => undefined} />);
    await user.click(screen.getByTestId('tab-goals'));
    return user;
}

const t: SummaryTranslate = i18n.t.bind(i18n);
const skillStats = (attempts: number, correct: number): SkillStats => ({
    attempts, correct, consecutiveCorrect: 0, consecutiveWrong: 0, lastPlayedAt: 1, avgSpeedMs: 2000,
});
const capabilities = (skills: Record<string, SkillStats>): UserCapabilityProfile => ({
    skills, currentFocus: 'addition', consecutiveFailures: 0, estimatedLevel: 1, streak: 0,
});

describe('buildWeeklyParentSummary', () => {
    it('summarises Math (in-window only) and Prep with Hebrew copy', () => {
        const kid = profile('נועה', { sessionHistory: [session(), session({ date: '2026-03-01', durationSec: 3600 })] });
        const text = buildWeeklyParentSummary(kid, prepState(), { today: TODAY, t, prepSkillLabel: () => 'המספר החסר' });
        expect(text).toContain('נועה');
        expect(text).toContain('1 תרגולים, 10 דקות');
        expect(text).toContain('4/5 (80%)');
        expect(text).toContain('המספר החסר');
        expect(text).not.toContain('60 דקות');
        assertClean(text);
    });

    it('is warm and NaN-free for an empty profile and null prep', () => {
        const text = buildWeeklyParentSummary(profile('דני'), null, { today: TODAY, t });
        expect(text).toContain('עוד לא תרגלנו');
        expect(text).toContain('כל הכבוד');
        assertClean(text);
    });

    it('survives sessions with missing numeric fields', () => {
        const partial = { date: TODAY, skillFocus: 'x', gameMode: 'practice' } as Partial<SessionRecord> as SessionRecord;
        assertClean(buildWeeklyParentSummary(profile('דני', { sessionHistory: [partial] }), null, { today: TODAY, t }));
    });

    it('names overall strongest/weakest Math skills via shared labels, never raw keys', () => {
        const caps = capabilities({ addition_simple: skillStats(10, 9), series_geometric: skillStats(10, 3) });
        const text = buildWeeklyParentSummary(profile('נועה', { sessionHistory: [session()], capabilities: caps }), null, { today: TODAY, t });
        expect(text).toContain('⭐ חוזק כללי: חיבור');
        expect(text).toContain('🌱 כדאי לחזק: סדרות הנדסיות');
        expect(text).not.toContain('של השבוע');
        expect(text).not.toContain('series_geometric');
    });

    it('omits the weakest line when it equals the strongest', () => {
        const caps = capabilities({ addition_simple: skillStats(10, 9) });
        const text = buildWeeklyParentSummary(profile('נועה', { sessionHistory: [session()], capabilities: caps }), null, { today: TODAY, t });
        expect(text).toContain('⭐ חוזק כללי:');
        expect(text).not.toContain('🌱 כדאי לחזק:');
    });

    it('renders English copy with no Hebrew when the locale is en', () => {
        const text = buildWeeklyParentSummary(profile('Noa', { sessionHistory: [session()], capabilities: capabilities({ addition_simple: skillStats(10, 9) }) }), prepState(), { today: TODAY, t: i18n.getFixedT('en') });
        expect(text).toContain('Weekly summary for');
        expect(text).toContain('Math:');
        expect(text).toContain('Overall strength:');
        expect(text).not.toMatch(/[֐-׿]/);
    });
});

describe('Unified Tab 2', () => {
    it('hides the track switch without prep enabled or stored prep data', async () => {
        mockProfiles = [profile('a')];
        await openGoalsTab();
        expect(screen.queryByTestId('analytics-track-switch')).toBeNull();
        expect(screen.getByTestId('weekly-goal-card')).toBeTruthy();
    });

    it.each([
        ['giftedPrepEnabled: true', true],
        ['giftedPrepEnabled: false with stored data', false],
    ])('shows the switch and real Prep panel (%s)', async (_label, enabled) => {
        mockProfiles = [profile('a', { giftedPrepEnabled: enabled }), profile('b')];
        savePrepProgress('a', prepState());
        expect(localStorage.getItem(prepStorageKey('a'))).not.toBeNull();
        const user = await openGoalsTab();
        expect(screen.getByTestId('analytics-track-switch').className).toContain('min-h-[44px]');
        expect(screen.getByTestId('analytics-track-math').getAttribute('aria-pressed')).toBe('true');
        await user.click(screen.getByTestId('analytics-track-prep'));
        expect(screen.getByTestId('prep-progress-panel')).toBeTruthy();
        expect(screen.getAllByTestId('prep-mock-card').length).toBeGreaterThan(0);
        expect(screen.queryByTestId('weekly-goal-card')).toBeNull();

        await user.selectOptions(screen.getByTestId('parent-child-switcher'), 'b');
        expect(screen.queryByTestId('analytics-track-switch')).toBeNull();
        expect(screen.getByTestId('weekly-goal-card')).toBeTruthy();
        expect(screen.queryByTestId('prep-progress-panel')).toBeNull();
    });

    it('copies the Hebrew summary to the clipboard and flips the button label', async () => {
        mockProfiles = [profile('נועה', { giftedPrepEnabled: true })];
        savePrepProgress('נועה', prepState());
        const user = await openGoalsTab();
        const writeText = vi.fn().mockResolvedValue(undefined);
        Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
        const btn = screen.getByTestId('copy-weekly-summary-btn');
        expect(btn.className).toContain('min-h-[44px]');
        expect(btn.textContent).toBe('העתק סיכום שבועי');
        await user.click(btn);
        expect(writeText).toHaveBeenCalledTimes(1);
        const copied = String(writeText.mock.calls[0][0]);
        expect(copied).toContain('נועה');
        expect(copied).toContain('המספר החסר');
        expect(copied).not.toContain('missing-number');
        assertClean(copied);
        expect(screen.getByTestId('copy-weekly-summary-btn').textContent).toBe('הועתק!');
    });

    it('shows a selectable fallback when the clipboard write fails', async () => {
        mockProfiles = [profile('נועה')];
        const user = await openGoalsTab();
        const writeText = vi.fn().mockRejectedValue(new Error('denied'));
        Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
        expect(screen.queryByTestId('weekly-summary-fallback')).toBeNull();
        await user.click(screen.getByTestId('copy-weekly-summary-btn'));
        const fallback = screen.getByTestId('weekly-summary-fallback') as HTMLTextAreaElement;
        expect(fallback.readOnly).toBe(true);
        expect(fallback.value).toContain('נועה');
        expect(fallback.value).toContain('כל הכבוד');
        expect(screen.getByText('לא הצלחנו להעתיק אוטומטית — אפשר לסמן ולהעתיק:')).toBeTruthy();
        expect(screen.getByTestId('copy-weekly-summary-btn').textContent).toBe('העתק סיכום שבועי');
    });
});

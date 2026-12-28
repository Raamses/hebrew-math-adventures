// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18n from '../../../i18n';
import { ParentDashboard } from '../ParentDashboard';
import { SessionHistoryList } from '../SessionHistoryList';
import { SkillBreakdown } from '../SkillBreakdown';
import type { SessionRecord } from '../../../types/analytics';
import type { UserProfile } from '../../../types/user';

let mockProfiles: UserProfile[] = [];
let mockCurrentId = '';
const mockSwitchProfile = vi.fn((id: string) => {
    mockCurrentId = id;
});
vi.mock('../../../context/ProfileContext', () => ({
    useProfile: () => ({
        profile: mockProfiles.find(p => p.id === mockCurrentId) ?? mockProfiles[0],
        allProfiles: mockProfiles,
        switchProfile: mockSwitchProfile,
    }),
}));
vi.mock('../PostcardHub', () => ({ PostcardHub: () => <div /> }));
vi.mock('../ParentGamesHub', () => ({ ParentGamesHub: () => <div /> }));
vi.mock('../ProfileManager', () => ({ ProfileManager: () => <div /> }));

function session(overrides: Partial<SessionRecord> = {}): SessionRecord {
    return { date: '2026-01-01', durationSec: 120, correct: 8, attempts: 10, skillFocus: 'addition_simple', gameMode: 'practice', ...overrides };
}

function profile(id: string, sessionHistory: SessionRecord[]): UserProfile {
    return {
        id, name: id, age: 7, avatarId: '🦉', mascotId: 'owl', themeId: 'default', createdAt: 1, lastPlayedAt: 2,
        streak: 0, unlockedBadges: [], settings: { musicVolume: 0.8, sfxVolume: 0.8, isMuted: false }, sessionHistory,
    };
}

const MIXED: readonly SessionRecord[] = [
    session({ date: '2026-02-01', gameMode: 'practice', durationSec: 120, correct: 8, attempts: 10 }),
    session({ date: '2026-02-02', gameMode: 'bubble', durationSec: 60, correct: 5, attempts: 10 }),
    session({ date: '2026-02-03', gameMode: 'practice', durationSec: 30, correct: 6, attempts: 10 }),
];

const stat = (id: 'count' | 'minutes' | 'accuracy'): string => screen.getByTestId(`math-history-stat-${id}`).textContent ?? '';
const rows = (): HTMLElement[] => screen.queryAllByTestId('math-session-row');
const chip = (name: string): HTMLElement => screen.getByRole('button', { name });

let prevLanguage = 'he';
beforeAll(async () => {
    prevLanguage = i18n.language;
    await i18n.changeLanguage('he');
});
afterAll(async () => {
    await i18n.changeLanguage(prevLanguage);
});
afterEach(() => {
    cleanup();
    mockProfiles = [];
    mockCurrentId = '';
});

describe('SessionHistoryList', () => {
    it('shows the empty state and no rows when there are no sessions', () => {
        render(<SessionHistoryList sessions={[]} />);
        expect(screen.getByTestId('math-history-empty').textContent).toContain('עוד לא נרשמו תרגולים');
        expect(rows()).toHaveLength(0);
    });

    it('lists newest first, caps at 20 rows and does not mutate the input', () => {
        const input = Array.from({ length: 25 }, (_, i) => session({ date: `2026-03-${String(i + 1).padStart(2, '0')}` }));
        const snapshot = input.map(s => s.date);
        render(<SessionHistoryList sessions={input} />);
        const shown = rows();
        expect(shown).toHaveLength(20);
        expect(within(shown[0]).getByText('2026-03-25')).toBeTruthy();
        expect(within(shown[19]).getByText('2026-03-06')).toBeTruthy();
        expect(screen.queryByText('2026-03-05')).toBeNull();
        expect(input.map(s => s.date)).toEqual(snapshot);
        expect(stat('count')).toBe('25');
    });

    it('filters by mode, updates the stats and toggles aria-pressed on 44px chips', async () => {
        render(<SessionHistoryList sessions={MIXED} />);
        expect(chip('הכל').className).toContain('min-h-[44px]');
        expect(chip('הכל').getAttribute('aria-pressed')).toBe('true');
        expect([stat('count'), stat('minutes'), stat('accuracy')]).toEqual(['3', '4', '63%']);

        await userEvent.click(chip('תרגול'));
        expect(chip('תרגול').getAttribute('aria-pressed')).toBe('true');
        expect(chip('הכל').getAttribute('aria-pressed')).toBe('false');
        expect(rows().map(r => r.getAttribute('data-mode'))).toEqual(['practice', 'practice']);
        expect([stat('count'), stat('minutes'), stat('accuracy')]).toEqual(['2', '3', '70%']);

        await userEvent.click(chip('חייזרים'));
        expect(rows()).toHaveLength(0);
        expect(screen.getByTestId('math-history-empty-filtered').textContent).toContain('אין תרגולים במצב הזה');
        expect(screen.queryByTestId('math-history-empty')).toBeNull();
        expect(chip('הכל')).toBeTruthy();
    });

    it('offers a story chip that filters story sessions', async () => {
        render(<SessionHistoryList sessions={[session({ gameMode: 'story', date: '2026-02-09' }), ...MIXED]} />);
        await userEvent.click(chip('סיפור'));
        expect(rows().map(r => r.getAttribute('data-mode'))).toEqual(['story']);
        expect(stat('count')).toBe('1');
    });

    it('renders real producer skillFocus values as localized labels, never raw keys', () => {
        const focuses = ['addition_simple', 'sub_borrow', 'word', 'sensory', 'mixed', 'memory', 'future_focus'];
        render(<SessionHistoryList sessions={focuses.map((skillFocus, i) => session({ skillFocus, date: `2026-06-0${i + 1}` }))} />);
        const text = rows().map(r => r.textContent ?? '').join('|');
        for (const label of ['חיבור', 'חיסור', 'בעיות מילוליות', 'אימון חושי', 'מעורב', 'זיכרון', 'תרגול כללי']) {
            expect(text).toContain(label);
        }
        expect(text).not.toMatch(/addition_simple|sub_borrow|word|sensory|mixed|future_focus/);
    });

    it('renders zero-attempt sessions as 0/0 and 0% (never NaN) with seconds for short durations', () => {
        render(<SessionHistoryList sessions={[session({ attempts: 0, correct: 0, durationSec: 45 })]} />);
        const text = rows()[0].textContent ?? '';
        expect(text).toContain('0/0');
        expect(text).toContain('0%');
        expect(text).toContain('45 שנ׳');
        expect(document.body.textContent).not.toContain('NaN');
        expect(stat('accuracy')).toBe('0%');
    });

    it('treats missing numeric fields as 0 (never NaN)', () => {
        const partial = { date: '2026-07-01', skillFocus: 'mixed', gameMode: 'practice' } as Partial<SessionRecord> as SessionRecord;
        render(<SessionHistoryList sessions={[partial]} />);
        const text = rows()[0].textContent ?? '';
        expect(text).toContain('0/0');
        expect(text).toContain('0%');
        expect(text).toContain('0 שנ׳');
        expect(document.body.textContent).not.toContain('NaN');
    });
});

describe('SkillBreakdown session history', () => {
    it('uses the supplied profile history and hides the profile selector', () => {
        mockProfiles = [profile('a', [session({ date: '2026-04-01' })])];
        const supplied = profile('b', [session({ date: '2026-05-09' }), session({ date: '2026-05-10' })]);
        render(<SkillBreakdown profile={supplied} />);
        expect(screen.queryByRole('combobox')).toBeNull();
        expect(rows().map(r => within(r).getByText(/2026-/).textContent)).toEqual(['2026-05-10', '2026-05-09']);
    });

    it('keeps the profile selector when no profile is supplied', () => {
        mockProfiles = [profile('a', [session({ date: '2026-04-01' })])];
        render(<SkillBreakdown />);
        expect(screen.getByRole('combobox')).toBeTruthy();
        expect(rows()).toHaveLength(1);
        expect(screen.getByText('2026-04-01')).toBeTruthy();
    });
});

describe('ParentDashboard goals tab', () => {
    it('has no duplicate selector and follows the dashboard child switcher', async () => {
        mockProfiles = [profile('c1', [session({ date: '2026-08-01' })]), profile('c2', [session({ date: '2026-09-01' }), session({ date: '2026-09-02' })])];
        mockCurrentId = 'c1';
        render(<ParentDashboard onExit={vi.fn()} />);
        await userEvent.click(screen.getByTestId('tab-goals'));
        const tab = screen.getByTestId('parent-goals-tab');
        expect(within(tab).queryByText('בחר פרופיל')).toBeNull();
        expect(within(tab).getAllByRole('combobox').map(el => el.getAttribute('data-testid'))).toEqual(['weekly-goal-skill-picker']);
        expect(within(tab).getAllByTestId('math-session-row').map(r => within(r).getByText(/2026-/).textContent)).toEqual(['2026-08-01']);

        await userEvent.selectOptions(screen.getByTestId('parent-child-switcher'), 'c2');
        expect(within(screen.getByTestId('parent-goals-tab')).getAllByTestId('math-session-row').map(r => within(r).getByText(/2026-/).textContent))
            .toEqual(['2026-09-02', '2026-09-01']);
    });
});

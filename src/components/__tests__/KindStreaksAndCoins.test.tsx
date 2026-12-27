// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, renderHook, act, screen, fireEvent, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { DailyQuest } from '../../data/dailyQuests';
import type { QuestContextType } from '../../context/QuestContext';

interface ProfileOverride {
  profile: {
    id?: string;
    streak: number;
    unlockedBadges: string[];
    sessionHistory: never[];
  };
}

const mocks = vi.hoisted(() => ({
  profileOverride: null as ProfileOverride | null,
  questOverride: null as QuestContextType | null,
  claimQuest: vi.fn(),
}));

vi.mock('../../context/ProfileContext', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../context/ProfileContext')>();
  return {
    ...actual,
    useProfile: () =>
      mocks.profileOverride
        ? (mocks.profileOverride as unknown as ReturnType<typeof actual.useProfile>)
        : actual.useProfile(),
  };
});

vi.mock('../../context/QuestContext', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../context/QuestContext')>();
  return {
    ...actual,
    useQuest: () => mocks.questOverride ?? actual.useQuest(),
  };
});

vi.mock('../parent/CelebrationTray', () => ({
  KidCelebrationDelivery: () => null,
}));

import { ProfileProvider, useProfile } from '../../context/ProfileContext';
import { QuestProvider, useQuest } from '../../context/QuestContext';
import { BadgeCollection } from '../badges/BadgeCollection';
import { QuestPanel } from '../quests/QuestPanel';
import { awardSessionCoins } from '../PracticeMode';

const makeQuest = (id: string, target: number): DailyQuest => ({
  id,
  metric: 'correct_answers',
  target,
  gemReward: 2,
  titleKey: `quest.test_${id}`,
  descKey: `quest.test_${id}_d`,
  icon: '🎯',
});

// Full, strictly typed QuestContext fixture; tests spread overrides on top of it.
const baseQuestState = {
  todayChallenge: {
    date: '2026-01-01',
    mode: 'classic',
    problemType: 'addition_simple',
    target: 10,
    reward: 5,
    titleKey: 'daily.title',
    descriptionKey: 'daily.desc',
  },
  hasCompletedToday: false,
  dailyStreak: 0,
  dailyProgress: {
    dailyStamps: [],
    totalCoinsEarned: 0,
    dailyChallengeCorrect: 0,
    dailyChallengeDate: '',
  },
  dailyChallengeCorrect: 0,
  addDailyChallengeCorrect: vi.fn(),
  completeDailyChallenge: () => null,
  stampAlbumProgress: 0,
  todayQuests: [],
  questProgress: {},
  questClaimed: [],
  recordQuestEvent: vi.fn(),
  claimQuest: mocks.claimQuest,
} satisfies QuestContextType;

const Providers = ({ children }: { children: ReactNode }) => (
  <ProfileProvider>
    <QuestProvider>{children}</QuestProvider>
  </ProfileProvider>
);

const useBoth = () => ({ profileCtx: useProfile(), quest: useQuest() });

describe('W1.1 kind streaks & real coins', () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.profileOverride = null;
    mocks.questOverride = null;
    mocks.claimQuest.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('ProfileContext.addCoins adds, persists, ignores invalid amounts and floors fractions', async () => {
    const { result } = renderHook(() => useProfile(), { wrapper: ProfileProvider });

    await act(async () => {
      await result.current.createProfile('תמר', 7, '👧', 'owl');
    });
    const startCoins = result.current.profile?.coins ?? 0;

    act(() => result.current.addCoins(5));
    expect(result.current.profile?.coins).toBe(startCoins + 5);

    const stored = JSON.parse(localStorage.getItem('hebrew-math-profiles') ?? '[]') as Array<{ coins?: number }>;
    expect(stored[0].coins).toBe(startCoins + 5);

    act(() => result.current.addCoins(0));
    act(() => result.current.addCoins(-3));
    act(() => result.current.addCoins(Number.NaN));
    act(() => result.current.addCoins(Number.POSITIVE_INFINITY));
    act(() => result.current.addCoins(0.5));
    expect(result.current.profile?.coins).toBe(startCoins + 5);

    act(() => result.current.addCoins(2.9));
    expect(result.current.profile?.coins).toBe(startCoins + 7);
  });

  it('addCoins accumulates across calls in the same synchronous tick (no stale closure)', async () => {
    const { result } = renderHook(() => useBoth(), { wrapper: Providers });

    await act(async () => {
      await result.current.profileCtx.createProfile('תמר', 7, '👧', 'owl');
    });
    const startCoins = result.current.profileCtx.profile?.coins ?? 0;

    act(() => {
      result.current.profileCtx.addCoins(3);
      result.current.profileCtx.addCoins(4);
    });

    expect(result.current.profileCtx.profile?.coins).toBe(startCoins + 7);
    const stored = JSON.parse(localStorage.getItem('hebrew-math-profiles') ?? '[]') as Array<{ coins?: number }>;
    expect(stored[0].coins).toBe(startCoins + 7);
  });

  it('awardSessionCoins awards one coin per correct answer and persists via ProfileContext', async () => {
    const spy = vi.fn();
    expect(awardSessionCoins(7, spy)).toBe(7);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(7);

    const { result } = renderHook(() => useProfile(), { wrapper: ProfileProvider });
    await act(async () => {
      await result.current.createProfile('תמר', 7, '👧', 'owl');
    });
    const startCoins = result.current.profile?.coins ?? 0;

    let awarded = 0;
    act(() => {
      awarded = awardSessionCoins(7, result.current.addCoins);
    });

    expect(awarded).toBe(7);
    expect(result.current.profile?.coins).toBe(startCoins + 7);
    const stored = JSON.parse(localStorage.getItem('hebrew-math-profiles') ?? '[]') as Array<{ coins?: number }>;
    expect(stored[0].coins).toBe(startCoins + 7);
  });

  it('awardSessionCoins ignores zero, negative, NaN and sub-one counts', () => {
    const spy = vi.fn();
    expect(awardSessionCoins(0, spy)).toBe(0);
    expect(awardSessionCoins(-2, spy)).toBe(0);
    expect(awardSessionCoins(Number.NaN, spy)).toBe(0);
    expect(awardSessionCoins(0.5, spy)).toBe(0);
    expect(spy).not.toHaveBeenCalled();
  });

  it('practice coins and the daily-challenge reward both persist when awarded in the same tick', async () => {
    const { result } = renderHook(() => useBoth(), { wrapper: Providers });

    await act(async () => {
      await result.current.profileCtx.createProfile('תמר', 7, '👧', 'owl');
    });
    const startCoins = result.current.profileCtx.profile?.coins ?? 0;

    const captured: { value: ReturnType<QuestContextType['completeDailyChallenge']> } = { value: null };
    act(() => {
      result.current.profileCtx.addCoins(5);
      captured.value = result.current.quest.completeDailyChallenge();
    });

    expect(captured.value).not.toBeNull();
    const total = captured.value?.total ?? 0;
    expect(total).toBeGreaterThan(0);
    expect(result.current.profileCtx.profile?.coins).toBe(startCoins + 5 + total);
    // The daily fields still land on the profile alongside the coins
    expect(result.current.profileCtx.profile?.dailyStamps?.length).toBe(1);

    const stored = JSON.parse(localStorage.getItem('hebrew-math-profiles') ?? '[]') as Array<{ coins?: number }>;
    expect(stored[0].coins).toBe(startCoins + 5 + total);
  });

  it('recordQuestEvent + flush clamps stored quest progress at the quest target', async () => {
    const { result } = renderHook(() => useBoth(), { wrapper: Providers });

    await act(async () => {
      await result.current.profileCtx.createProfile('תמר', 7, '👧', 'owl');
    });

    const quest = result.current.quest.todayQuests[0];
    expect(quest).toBeDefined();

    vi.useFakeTimers();

    act(() => {
      result.current.quest.recordQuestEvent(quest.metric, quest.target + 100);
    });
    act(() => {
      vi.advanceTimersByTime(2100);
    });
    expect(result.current.quest.questProgress[quest.id]).toBe(quest.target);

    // A second batch on top of an already-complete quest must not push it past the target
    act(() => {
      result.current.quest.recordQuestEvent(quest.metric, 5);
    });
    act(() => {
      vi.advanceTimersByTime(2100);
    });
    for (const q of result.current.quest.todayQuests) {
      expect(result.current.quest.questProgress[q.id] ?? 0).toBeLessThanOrEqual(q.target);
    }
    expect(result.current.quest.questProgress[quest.id]).toBe(quest.target);
  });

  it('BadgeCollection reads the calendar dailyStreak from useQuest, not profile.streak', () => {
    mocks.profileOverride = {
      profile: { streak: 0, unlockedBadges: [], sessionHistory: [] },
    };
    mocks.questOverride = { ...baseQuestState, dailyStreak: 3 };

    render(<BadgeCollection open={true} onClose={vi.fn()} />);

    const badge = screen.getByTestId('badge-dedicated');
    expect(within(badge).getByText('3/3')).toBeTruthy();
    expect(within(badge).queryByText('0/3')).toBeNull();
  });

  it('QuestPanel renders today quests and claims a completed one', () => {
    mocks.profileOverride = {
      profile: { streak: 0, unlockedBadges: [], sessionHistory: [] },
    };
    const open = makeQuest('open', 10);
    const done = makeQuest('done', 5);
    mocks.questOverride = {
      ...baseQuestState,
      todayQuests: [open, done],
      questProgress: { open: 4, done: 9 },
    };

    render(<QuestPanel onStartChallenge={vi.fn()} />);

    const openRow = screen.getByTestId('quest-panel-quest-open');
    const doneRow = screen.getByTestId('quest-panel-quest-done');
    expect(within(openRow).getByText('4/10')).toBeTruthy();
    // Progress is clamped to the target
    expect(within(doneRow).getByText('5/5')).toBeTruthy();

    // Only the completed quest exposes a claim button
    expect(within(openRow).queryByRole('button')).toBeNull();
    fireEvent.click(within(doneRow).getByRole('button'));
    expect(mocks.claimQuest).toHaveBeenCalledTimes(1);
    expect(mocks.claimQuest).toHaveBeenCalledWith(done.id);
  });
});

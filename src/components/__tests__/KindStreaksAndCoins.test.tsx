// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, renderHook, act, screen, fireEvent, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { DailyQuest } from '../../data/dailyQuests';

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
  questState: {} as Record<string, unknown>,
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

vi.mock('../../context/QuestContext', () => ({
  useQuest: () => mocks.questState,
}));

vi.mock('../parent/CelebrationTray', () => ({
  KidCelebrationDelivery: () => null,
}));

import { ProfileProvider, useProfile } from '../../context/ProfileContext';
import { BadgeCollection } from '../badges/BadgeCollection';
import { QuestPanel } from '../quests/QuestPanel';

const makeQuest = (id: string, target: number): DailyQuest => ({
  id,
  metric: 'correct_answers',
  target,
  gemReward: 2,
  titleKey: `quest.test_${id}`,
  descKey: `quest.test_${id}_d`,
  icon: '🎯',
});

describe('W1.1 kind streaks & real coins', () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.profileOverride = null;
    mocks.questState = {};
    mocks.claimQuest.mockReset();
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

  it('BadgeCollection reads the calendar dailyStreak from useQuest, not profile.streak', () => {
    mocks.profileOverride = {
      profile: { streak: 0, unlockedBadges: [], sessionHistory: [] },
    };
    mocks.questState = { dailyStreak: 3 };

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
    mocks.questState = {
      todayChallenge: { mode: 'STANDARD', target: 10, reward: 5 },
      hasCompletedToday: false,
      dailyStreak: 0,
      stampAlbumProgress: 0,
      dailyChallengeCorrect: 0,
      todayQuests: [open, done],
      questProgress: { open: 4, done: 9 },
      questClaimed: [],
      claimQuest: mocks.claimQuest,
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

  it('PracticeMode contract: no streak wipe on wrong answers, awards real coins', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/components/PracticeMode.tsx'), 'utf8');
    expect(source).not.toContain('resetStreak');
    expect(source).toContain('addCoins(currentSession.correct)');
    expect(source).toContain('addCoins(session.correct)');
  });
});

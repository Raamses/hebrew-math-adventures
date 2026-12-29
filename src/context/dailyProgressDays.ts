import { getDailyChallenge } from '../data/dailyChallenges';
import { israelDay, shiftDay, utcDay, weekdayOf } from '../lib/israelDate';

export interface DailyProgress {
  dailyStamps: string[]; // dates completed (YYYY-MM-DD, Israel day)
  totalCoinsEarned: number;
  dailyChallengeCorrect: number; // accumulated correct answers for today's challenge
  dailyChallengeDate: string; // date of current challenge progress (resets daily)
  questProgress?: Record<string, number>;  // questId → progress count
  questClaimed?: string[];                  // claimed quest IDs
  questDate?: string;                       // date of current quest progress (resets daily)
  /** 'il' once the day keys are Israel days. Absent = saved before 2026-11-16, keyed by the UTC day. */
  dayKey?: 'il';
}

/**
 * Carry progress saved under UTC day keys over to Israel day keys, once.
 *
 * The rule: nothing done today is lost or done twice, and nothing is paid for work the kid did not do.
 * - When the UTC day and the Israel day are the same (Israel 02:00/03:00 to midnight), every key already means
 *   the same day, so nothing changes.
 * - Between Israel midnight and UTC midnight (00:00 to 02:00/03:00 Israel time), the old code still treated the
 *   UTC day as today, one day behind Israel. Its "today" was a different day's content: the daily seed changes
 *   every day, so the challenge and each quest slot usually mean something else on the Israel day.
 *   - The completed stamp moves to the Israel day (today's challenge counts as done, the streak chain is unbroken,
 *     no coins are paid). The UTC stamp stays as well.
 *   - The challenge's correct-answer count moves only if the Israel day's challenge is the same (mode, problem
 *     type and target); otherwise it stays on the old day and the provider resets it.
 *   - Quest progress and claims are dropped: the Israel day's quests are always different ones (see below).
 *
 * Saved data has no time of day, so a stamp made late in the Israel evening and one made after Israel midnight
 * look the same. Both count as today, which is what the kid saw just before the switch.
 *
 * Other day-keyed stores are not migrated (pet.lastFedDate, the parent streak's lastPlayedDate, the Equation and
 * Sudoku stored date): in that window they can differ by one day once, see the ADR 2026-11-israel-midnight-day.
 */
export function migrateUtcDayKeys(p: DailyProgress, now: Date | number = Date.now()): DailyProgress {
  if (p.dayKey === 'il') return p;
  const out: DailyProgress = { ...p, dayKey: 'il' };
  const u = utcDay(now);
  const il = israelDay(now);
  if (u === il) return out;

  if (p.dailyStamps.includes(u) && !p.dailyStamps.includes(il)) out.dailyStamps = [...p.dailyStamps, il];

  const oldC = getDailyChallenge(new Date(`${u}T12:00:00Z`));
  const newC = getDailyChallenge(new Date(now));
  const sameChallenge = oldC.mode === newC.mode && oldC.problemType === newC.problemType && oldC.target === newC.target;
  if (sameChallenge && p.dailyChallengeDate === u) out.dailyChallengeDate = il;

  // Quests never carry. Slot j is POOL[(seed + j) % 6], and from a UTC day to the next calendar day the seed
  // (sum of year, month, day) moves by +1, by 2 - lastDayOfMonth, or by -40 at the year end: never by a
  // multiple of 6. So no slot holds the same quest on the Israel day, and old progress or claims would pay for
  // or block a different quest. A test pins "no slot coincides" over a whole year, so a POOL change shows up.
  if (p.questDate === u) {
    out.questDate = il;
    out.questProgress = {};
    out.questClaimed = [];
  }
  return out;
}

/**
 * Forgiving daily streak of daily-challenge stamps (Israel days): at most 1 skipped day per Israel calendar week
 * (Sunday to Saturday) keeps the streak going. A skipped day adds nothing to the count, but does not break it.
 * Two missed days in a row always break it, and so does a second skip in the same calendar week.
 * The streak is alive if the last stamp is today, yesterday, or 2 days ago (the single missed day yesterday uses
 * that week's skip). Duplicate stamps count once (the old version let a repeated stamp break the chain).
 */
export function computeStreak(stamps: string[], now: Date | number = Date.now()): number {
  if (stamps.length === 0) return 0;
  const sorted = [...new Set(stamps)].sort();
  const weekStart = (day: string) => shiftDay(day, -weekdayOf(day));
  const usedSkipWeeks = new Set<string>();

  const today = israelDay(now);
  const last = sorted[sorted.length - 1];
  if (last === today || last === shiftDay(today, -1)) {
    // alive, no skip used yet
  } else if (last === shiftDay(today, -2)) {
    usedSkipWeeks.add(weekStart(shiftDay(today, -1)));
  } else {
    return 0;
  }

  let streak = 1;
  for (let i = sorted.length - 2; i >= 0; i--) {
    const prev = sorted[i];
    const next = sorted[i + 1];
    if (shiftDay(prev, 1) === next) {
      streak++;
    } else if (shiftDay(prev, 2) === next) {
      const wk = weekStart(shiftDay(prev, 1));
      if (!usedSkipWeeks.has(wk)) {
        usedSkipWeeks.add(wk);
        streak++;
      } else {
        break;
      }
    } else {
      break;
    }
  }
  return streak;
}

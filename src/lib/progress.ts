import { supabase } from '@/lib/supabase';

// Must match get_my_stats() in supabase/migrations/20261218040000_progress.sql.
export const MAX_MINUTES_PER_CALL = 30;
export const STREAK_MINUTES = 2;
const CALL_BONUS_XP = 5;

export type Stats = {
  totalCalls: number;
  totalMinutes: number;
  xp: number;
  currentStreak: number;
  bestStreak: number;
  talkedToday: boolean;
};

/** XP earned for one call of this many seconds. */
export function xpForCall(seconds: number): number {
  const minutes = Math.floor(Math.min(seconds / 60, MAX_MINUTES_PER_CALL));
  return minutes + (minutes >= STREAK_MINUTES ? CALL_BONUS_XP : 0);
}

/**
 * Level from total XP. Level n starts at 25·n·(n−1) XP: 0, 50, 150, 300, 500, 750…
 * Returns the level and progress towards the next one.
 */
export function levelFromXp(xp: number) {
  let level = 1;
  while (25 * (level + 1) * level <= xp) level++;
  const start = 25 * level * (level - 1);
  const next = 25 * (level + 1) * level;
  return { level, progress: xp - start, needed: next - start };
}

function timezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export async function getMyStats(): Promise<Stats> {
  const { data, error } = await supabase.rpc('get_my_stats', { p_tz: timezone() });
  if (error) throw error;
  const row = (data as Record<string, number | boolean>[])[0] ?? {};
  return {
    totalCalls: Number(row.total_calls ?? 0),
    totalMinutes: Number(row.total_minutes ?? 0),
    xp: Number(row.xp ?? 0),
    currentStreak: Number(row.current_streak ?? 0),
    bestStreak: Number(row.best_streak ?? 0),
    talkedToday: Boolean(row.talked_today),
  };
}

/** Tells the server both people are connected (talk time starts now). */
export async function startMatch(matchId: string): Promise<void> {
  const { error } = await supabase.rpc('start_match', { p_match_id: matchId });
  if (error) console.warn('start_match failed', error.message);
}

export async function ratePartner(matchId: string, positive: boolean): Promise<void> {
  const { error } = await supabase.rpc('rate_partner', { p_match_id: matchId, p_positive: positive });
  if (error) throw new Error('Could not save your rating.');
}

/** "04:07" */
export function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

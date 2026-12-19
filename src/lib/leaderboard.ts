import AsyncStorage from '@react-native-async-storage/async-storage';

import { BADGES, type BadgeCounts } from '@/constants/badges';
import type { Stats } from '@/lib/progress';
import { supabase } from '@/lib/supabase';

export type LeaderRow = {
  rank: number;
  display_name: string;
  xp: number;
  minutes: number;
  is_me: boolean;
  /** League only: moving up or down when the week ends (if it ended now). */
  zone: 'up' | 'down' | null;
};
export type LeaderScope = 'league' | 'level' | 'friends';

export const LEAGUES = [
  { name: 'Bronze', emoji: '🥉' },
  { name: 'Silver', emoji: '🥈' },
  { name: 'Gold', emoji: '🥇' },
  { name: 'Diamond', emoji: '💎' },
] as const;

export type MyLeague = {
  tier: number;
  members: number;
  /** Set when last week closed and you were ranked or moved. */
  lastWeek: { oldTier: number; newTier: number; rank: number } | null;
};

export async function getMyLeague(): Promise<MyLeague> {
  const { data, error } = await supabase.rpc('my_league');
  if (error) throw error;
  const row = (data as Record<string, number | null>[])[0] ?? {};
  return {
    tier: Number(row.tier ?? 0),
    members: Number(row.members ?? 0),
    lastWeek:
      row.last_new_tier == null
        ? null
        : { oldTier: Number(row.last_old_tier), newTier: Number(row.last_new_tier), rank: Number(row.last_rank) },
  };
}

/** This week's top 20 (plus you, if you're lower). Resets every Monday. */
export async function getLeaderboard(scope: LeaderScope): Promise<LeaderRow[]> {
  const { data, error } = await supabase.rpc('weekly_leaderboard', { p_scope: scope });
  if (error) throw error;
  return (data as LeaderRow[]) ?? [];
}

export async function getBadgeCounts(stats: Stats): Promise<BadgeCounts> {
  const { data, error } = await supabase.rpc('badge_counts');
  if (error) throw error;
  const row = (data as Record<string, number>[])[0] ?? {};
  return {
    calls: stats.totalCalls,
    minutes: stats.totalMinutes,
    bestStreak: stats.bestStreak,
    friends: Number(row.friends ?? 0),
    savedPhrases: Number(row.saved_phrases ?? 0),
    reviews: Number(row.reviews ?? 0),
    reviewDays: Number(row.review_days ?? 0),
    aiFeedbacks: Number(row.ai_feedbacks ?? 0),
    bestLeague: Number(row.best_league ?? 0),
  };
}

export function earnedBadges(counts: BadgeCounts): Set<string> {
  return new Set(BADGES.filter((b) => counts[b.counter] >= b.goal).map((b) => b.id));
}

const SEEN_KEY = 'speakmate.seenBadges';

/** Badges earned since the user last looked (for the "New badge!" banner). Marks them as seen. */
export async function takeNewBadges(earned: Set<string>): Promise<string[]> {
  const raw = await AsyncStorage.getItem(SEEN_KEY).catch(() => null);
  const seen = new Set<string>(raw ? (JSON.parse(raw) as string[]) : []);
  const fresh = [...earned].filter((id) => !seen.has(id));
  if (fresh.length) await AsyncStorage.setItem(SEEN_KEY, JSON.stringify([...earned])).catch(() => {});
  // First time ever: don't celebrate old achievements all at once.
  return raw === null ? [] : fresh;
}

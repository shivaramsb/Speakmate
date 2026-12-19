import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BadgeShare } from '@/components/badge-share';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { BADGES, type Badge } from '@/constants/badges';
import { LEVELS } from '@/constants/levels';
import { Brand, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import {
  earnedBadges,
  getBadgeCounts,
  getLeaderboard,
  getMyLeague,
  LEAGUES,
  takeNewBadges,
  type LeaderRow,
  type LeaderScope,
  type MyLeague,
} from '@/lib/leaderboard';
import { getMyStats } from '@/lib/progress';

const MEDALS = ['🥇', '🥈', '🥉'];

/** Days until the weekly reset (Monday 00:00 UTC). */
function daysUntilReset(): number {
  const day = new Date().getUTCDay(); // 0 = Sunday
  return day === 0 ? 1 : 8 - day;
}

/** Weekly leaderboard (league, level or friends), league status and badges. */
export default function AchievementsScreen() {
  const theme = useTheme();
  const { profile } = useAuth();
  const [scope, setScope] = useState<LeaderScope>('league');
  const [rows, setRows] = useState<LeaderRow[] | null>(null);
  const [league, setLeague] = useState<MyLeague | null>(null);
  const [earned, setEarned] = useState<Set<string> | null>(null);
  const [sharing, setSharing] = useState<Badge | null>(null);
  const [error, setError] = useState<string | null>(null);
  const levelLabel = LEVELS.find((l) => l.value === profile?.level)?.label ?? '';

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setRows(null);
      getLeaderboard(scope)
        .then((r) => active && setRows(r))
        .catch(() => active && setError('Could not load the leaderboard.'));
      return () => {
        active = false;
      };
    }, [scope]),
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      getMyLeague()
        .then((l) => active && setLeague(l))
        .catch(() => {});
      getMyStats()
        .then(getBadgeCounts)
        .then(async (counts) => {
          const set = earnedBadges(counts);
          await takeNewBadges(set); // seen here, so Home stops announcing them
          if (active) setEarned(set);
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }, []),
  );

  const resetIn = daysUntilReset();
  const myLeague = league ? LEAGUES[league.tier] : null;
  const moved = league?.lastWeek && league.lastWeek.newTier !== league.lastWeek.oldTier ? league.lastWeek : null;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.header}>
            <Button title="‹ Back" variant="link" onPress={() => router.back()} />
            <ThemedText type="subtitle">
              {myLeague ? `${myLeague.emoji} ${myLeague.name} league` : '🏆 This week'}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Ranked by this week&apos;s XP from calls. When the week ends (in {resetIn}{' '}
              {resetIn === 1 ? 'day' : 'days'}), the top 5 move up a league. The bottom 5, and anyone who
              didn&apos;t practise, move down.
            </ThemedText>
          </View>

          {moved && (
            <View style={[styles.banner, { backgroundColor: moved.newTier > moved.oldTier ? Brand.teal : theme.backgroundElement }]}>
              <ThemedText style={moved.newTier > moved.oldTier ? styles.bannerTextLight : undefined}>
                {moved.newTier > moved.oldTier
                  ? `🎉 You finished #${moved.rank} last week and moved up to ${LEAGUES[moved.newTier].name}!`
                  : `You moved down to ${LEAGUES[moved.newTier].name} last week. A few calls this week will win it back 💪`}
              </ThemedText>
            </View>
          )}

          <View style={styles.tabs}>
            {(['league', 'level', 'friends'] as const).map((s) => (
              <Pressable
                key={s}
                accessibilityRole="tab"
                accessibilityState={{ selected: scope === s }}
                onPress={() => setScope(s)}
                style={[styles.tab, { backgroundColor: scope === s ? Brand.teal : theme.backgroundElement }]}>
                <ThemedText style={scope === s && styles.selectedText}>
                  {s === 'league' ? 'League' : s === 'level' ? levelLabel || 'Level' : 'Friends'}
                </ThemedText>
              </Pressable>
            ))}
          </View>

          {error && <ThemedText style={styles.error}>{error}</ThemedText>}
          {!rows ? (
            <ActivityIndicator />
          ) : (
            <View style={[styles.board, { backgroundColor: theme.backgroundElement }]}>
              {rows.map((row) => (
                <View
                  key={`${row.rank}-${row.is_me}`}
                  style={[styles.row, row.is_me && { backgroundColor: theme.backgroundSelected }]}>
                  <ThemedText style={styles.rank}>{MEDALS[row.rank - 1] ?? `${row.rank}.`}</ThemedText>
                  <ThemedText style={styles.flex} numberOfLines={1}>
                    {row.display_name}
                    {row.is_me ? ' (you)' : ''}
                  </ThemedText>
                  {row.zone && (
                    <ThemedText style={{ color: row.zone === 'up' ? Brand.teal : Brand.danger }}>
                      {row.zone === 'up' ? '▲' : '▼'}
                    </ThemedText>
                  )}
                  <ThemedText type="small" themeColor="textSecondary">
                    {row.minutes} min
                  </ThemedText>
                  <ThemedText type="smallBold" style={styles.xp}>
                    {row.xp} XP
                  </ThemedText>
                </View>
              ))}
              {rows.length <= 1 && (
                <ThemedText type="small" themeColor="textSecondary" style={styles.hint}>
                  {scope === 'friends'
                    ? 'Add friends after good calls to compete with them here.'
                    : 'Nobody has earned XP this week yet. One call puts you on the board!'}
                </ThemedText>
              )}
              <ThemedText type="small" themeColor="textSecondary" style={styles.hint}>
                Calls with the same person count for up to 35 XP a week. Talk to different people to climb!
              </ThemedText>
            </View>
          )}

          <View style={styles.header}>
            <ThemedText type="subtitle">🎖️ Badges</ThemedText>
            {earned && (
              <ThemedText type="small" themeColor="textSecondary">
                {earned.size} of {BADGES.length} earned · tap one to share it
              </ThemedText>
            )}
          </View>
          <View style={styles.badges}>
            {BADGES.map((badge) => {
              const has = earned?.has(badge.id) ?? false;
              return (
                <Pressable
                  key={badge.id}
                  accessibilityRole="button"
                  accessibilityLabel={has ? `Share ${badge.name}` : `${badge.name}, locked: ${badge.how}`}
                  disabled={!has}
                  onPress={() => setSharing(badge)}
                  style={[styles.badge, { backgroundColor: theme.backgroundElement }, !has && styles.locked]}>
                  <ThemedText style={styles.badgeEmoji}>{has ? badge.emoji : '🔒'}</ThemedText>
                  <ThemedText type="smallBold" style={styles.center}>
                    {badge.name}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
                    {badge.how}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>

          <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
            Don&apos;t want to appear on leaderboards? Turn it off in Profile → Privacy & safety.
          </ThemedText>
        </ScrollView>
      </SafeAreaView>
      <BadgeShare badge={sharing} name={profile?.display_name ?? ''} onClose={() => setSharing(null)} />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  safeArea: { flex: 1, maxWidth: MaxContentWidth },
  content: { padding: Spacing.four, gap: Spacing.four },
  header: { gap: Spacing.one, alignItems: 'flex-start' },
  banner: { padding: Spacing.three, borderRadius: Spacing.three },
  bannerTextLight: { color: '#ffffff', fontWeight: '600' },
  tabs: { flexDirection: 'row', gap: Spacing.two },
  tab: { paddingVertical: Spacing.two, paddingHorizontal: Spacing.three, borderRadius: Spacing.three },
  selectedText: { color: '#ffffff', fontWeight: '600' },
  board: { borderRadius: Spacing.four, padding: Spacing.two, gap: Spacing.half },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.two,
    borderRadius: Spacing.two,
  },
  rank: { width: 32, textAlign: 'center' },
  flex: { flex: 1 },
  xp: { minWidth: 64, textAlign: 'right' },
  hint: { textAlign: 'center', padding: Spacing.two },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  badge: {
    width: '31%',
    flexGrow: 1,
    alignItems: 'center',
    gap: Spacing.half,
    padding: Spacing.three,
    borderRadius: Spacing.three,
  },
  locked: { opacity: 0.45 },
  badgeEmoji: { fontSize: 28, lineHeight: 36 },
  center: { textAlign: 'center' },
  error: { color: Brand.danger },
});

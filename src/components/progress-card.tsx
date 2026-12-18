import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Brand, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { levelFromXp, STREAK_MINUTES, type Stats } from '@/lib/progress';

/** Streak, level and XP on the Home screen. */
export function ProgressCard({ stats }: { stats: Stats }) {
  const theme = useTheme();
  const { level, progress, needed } = levelFromXp(stats.xp);
  const percent = Math.min(100, Math.round((progress / needed) * 100));

  const streakHint = stats.talkedToday
    ? "You've practised today. See you tomorrow!"
    : stats.currentStreak > 0
      ? `Talk ${STREAK_MINUTES}+ minutes today to keep your streak.`
      : `Talk ${STREAK_MINUTES}+ minutes to start a streak.`;

  return (
    <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
      <View style={styles.row}>
        <View style={styles.stat}>
          <ThemedText style={styles.big}>🔥 {stats.currentStreak}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            day streak
          </ThemedText>
        </View>
        <View style={styles.stat}>
          <ThemedText style={styles.big}>⭐ {level}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            level
          </ThemedText>
        </View>
        <View style={styles.stat}>
          <ThemedText style={styles.big}>{stats.totalMinutes}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            minutes talked
          </ThemedText>
        </View>
      </View>

      <View style={styles.levelRow}>
        <View
          style={[styles.track, { backgroundColor: theme.backgroundSelected }]}
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: needed, now: progress }}>
          <View style={[styles.fill, { width: `${percent}%` }]} />
        </View>
        <ThemedText type="small" themeColor="textSecondary">
          {progress}/{needed} XP to level {level + 1}
        </ThemedText>
      </View>

      <ThemedText type="small" themeColor={stats.talkedToday ? 'textSecondary' : 'accent'} style={styles.center}>
        {streakHint}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { alignSelf: 'stretch', borderRadius: Spacing.four, padding: Spacing.four, gap: Spacing.three },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  stat: { flex: 1, alignItems: 'center', gap: Spacing.half },
  big: { fontSize: 24, lineHeight: 30, fontWeight: '700', fontVariant: ['tabular-nums'] },
  levelRow: { gap: Spacing.one },
  track: { height: 10, borderRadius: 5, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 5, backgroundColor: Brand.teal },
  center: { textAlign: 'center' },
});

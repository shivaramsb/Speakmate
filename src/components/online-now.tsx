import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Brand, Spacing } from '@/constants/theme';
import { formatHour, getOnlineStats, type OnlineStats } from '@/lib/presence';

/** Refresh while Home is on screen. */
const REFRESH_MS = 30_000;

/** "🟢 12 online now at your level · 2 looking for a partner" and the best times to practise. */
export function OnlineNow({ levelLabel }: { levelLabel: string }) {
  const [stats, setStats] = useState<OnlineStats | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const load = () =>
        getOnlineStats()
          .then((s) => active && setStats(s))
          .catch(() => {});
      load();
      const timer = setInterval(load, REFRESH_MS);
      return () => {
        active = false;
        clearInterval(timer);
      };
    }, []),
  );

  if (!stats) return null;
  const level = levelLabel.toLowerCase();

  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <View style={styles.row}>
        <View style={[styles.dot, { backgroundColor: stats.online > 0 ? '#22C55E' : '#9CA3AF' }]} />
        <ThemedText type="smallBold" style={styles.flex}>
          {stats.online === 0
            ? `Nobody else at ${level} level is online right now`
            : `${stats.online} ${stats.online === 1 ? 'person' : 'people'} online now at ${level} level`}
        </ThemedText>
      </View>

      {stats.searching > 0 && (
        <ThemedText type="small" style={{ color: Brand.teal }}>
          👋 {stats.searching} looking for a partner right now. Tap Find a partner!
        </ThemedText>
      )}
      {stats.online === 0 && (
        <ThemedText type="small" themeColor="textSecondary">
          Try at a busy time below, or practise with the AI meanwhile.
        </ThemedText>
      )}

      <ThemedText type="small" themeColor="textSecondary">
        {stats.bestHours?.length
          ? `⏰ Best times to practise: ${stats.bestHours.map(formatHour).join(', ')}`
          : '⏰ Best times to practise: usually evenings. We will show exact times once more people are calling.'}
      </ThemedText>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  dot: { width: 10, height: 10, borderRadius: 5 },
  flex: { flex: 1 },
});

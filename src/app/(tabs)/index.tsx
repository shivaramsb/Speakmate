import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { NotificationPrompt } from '@/components/notification-prompt';
import { OnlineNow } from '@/components/online-now';
import { ProgressCard } from '@/components/progress-card';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { UpdateBanner } from '@/components/update-banner';
import { Button } from '@/components/ui/button';
import { LEVELS } from '@/constants/levels';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { scheduleStreakReminders } from '@/lib/notifications';
import { BADGES } from '@/constants/badges';
import { earnedBadges, getBadgeCounts, takeNewBadges } from '@/lib/leaderboard';
import { countDuePhrases } from '@/lib/phrases';
import { scheduleReviewReminders } from '@/lib/review-reminder';
import { getMyStats, type Stats } from '@/lib/progress';

export default function HomeScreen() {
  const { profile } = useAuth();
  const [stats, setStats] = useState<Stats | null>(null);
  const [due, setDue] = useState(0);
  const [newBadges, setNewBadges] = useState<string[]>([]);
  const levelLabel = LEVELS.find((l) => l.value === profile?.level)?.label ?? '';

  // Reload progress every time Home is shown (e.g. after a call).
  useFocusEffect(
    useCallback(() => {
      let active = true;
      getMyStats()
        .then((s) => {
          if (!active) return;
          setStats(s);
          scheduleStreakReminders(s); // keeps tonight's reminder in sync with today's practice
          return getBadgeCounts(s).then((counts) => takeNewBadges(earnedBadges(counts)));
        })
        .then((fresh) => active && fresh && fresh.length > 0 && setNewBadges(fresh))
        .catch((e) => console.warn('Could not load stats', e));
      countDuePhrases()
        .then((n) => active && setDue(n))
        .catch(() => {});
      scheduleReviewReminders();
      return () => {
        active = false;
      };
    }, []),
  );

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.hero}>
            <ThemedText type="title" style={styles.center}>
              Hi {profile?.display_name} 👋
            </ThemedText>
            <ThemedText themeColor="textSecondary" style={styles.center}>
              Practice English with real people in short voice calls.
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
              Level: {levelLabel} · change it in Profile
            </ThemedText>
          </View>

          <UpdateBanner />

          <OnlineNow levelLabel={levelLabel} />

          {newBadges.length > 0 && (
            <Button
              title={`🎉 New badge: ${newBadges
                .map((id) => BADGES.find((b) => b.id === id))
                .map((b) => (b ? `${b.emoji} ${b.name}` : ''))
                .join(', ')}`}
              variant="secondary"
              onPress={() => {
                setNewBadges([]);
                router.push('/achievements');
              }}
            />
          )}

          {stats && <ProgressCard stats={stats} />}

          {due > 0 && (
            <Button
              title={`📒 Daily review: ${Math.min(due, 10)} phrase${due === 1 ? '' : 's'} (2 min)`}
              variant="secondary"
              onPress={() => router.push('/review')}
            />
          )}

          <NotificationPrompt onEnabled={() => stats && scheduleStreakReminders(stats)} />

          <View style={styles.actions}>
            <Button title="Find a partner" onPress={() => router.push('/search')} />
            <Button title="👨‍👩‍👧 Group rooms (English club)" variant="secondary" onPress={() => router.push('/groups')} />
            <Button title="🤖 Practise with AI" variant="secondary" onPress={() => router.push('/practice')} />
            <View style={styles.row}>
              <Button title="📒 My phrases" variant="secondary" onPress={() => router.push('/phrases')} style={styles.flex} />
              <Button
                title="🏆 Leaderboard"
                variant="secondary"
                onPress={() => router.push('/achievements')}
                style={styles.flex}
              />
            </View>
            <Button title="🎁 Invite a friend: you both get 7 days of Premium" variant="link" onPress={() => router.push('/invite')} />
          </View>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  safeArea: { flex: 1, maxWidth: MaxContentWidth },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    gap: Spacing.five,
    paddingHorizontal: Spacing.four,
    paddingBottom: BottomTabInset + Spacing.three,
  },
  hero: { gap: Spacing.two },
  actions: { gap: Spacing.two },
  row: { flexDirection: 'row', gap: Spacing.two },
  flex: { flex: 1 },
  center: { textAlign: 'center' },
});

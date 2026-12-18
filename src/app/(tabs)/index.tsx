import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ProgressCard } from '@/components/progress-card';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { LEVELS } from '@/constants/levels';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { getMyStats, type Stats } from '@/lib/progress';

export default function HomeScreen() {
  const { profile } = useAuth();
  const [stats, setStats] = useState<Stats | null>(null);
  const levelLabel = LEVELS.find((l) => l.value === profile?.level)?.label ?? '';

  // Reload progress every time Home is shown (e.g. after a call).
  useFocusEffect(
    useCallback(() => {
      let active = true;
      getMyStats()
        .then((s) => active && setStats(s))
        .catch((e) => console.warn('Could not load stats', e));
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

          {stats && <ProgressCard stats={stats} />}

          <Button title="Find a partner" onPress={() => router.push('/search')} />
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
  center: { textAlign: 'center' },
});

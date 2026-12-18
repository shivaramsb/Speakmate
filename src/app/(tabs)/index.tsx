import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { LEVELS } from '@/constants/levels';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';

export default function HomeScreen() {
  const { profile } = useAuth();
  const levelLabel = LEVELS.find((l) => l.value === profile?.level)?.label ?? '';

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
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

        <Button title="Find a partner" onPress={() => router.push('/search')} />
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  safeArea: {
    flex: 1,
    maxWidth: MaxContentWidth,
    paddingHorizontal: Spacing.four,
    paddingBottom: BottomTabInset + Spacing.three,
    justifyContent: 'center',
    gap: Spacing.five,
  },
  hero: { gap: Spacing.two },
  center: { textAlign: 'center' },
});

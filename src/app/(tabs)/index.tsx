import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const LEVELS = ['Beginner', 'Intermediate', 'Advanced'] as const;
type Level = (typeof LEVELS)[number];

export default function HomeScreen() {
  const theme = useTheme();
  const [level, setLevel] = useState<Level>('Beginner');

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.hero}>
          <ThemedText type="title" style={styles.center}>
            Practice English with real people
          </ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.center}>
            Short voice calls with learners at your level.
          </ThemedText>
        </View>

        <View style={styles.section}>
          <ThemedText type="smallBold">Your level</ThemedText>
          <View style={styles.levels}>
            {LEVELS.map((item) => {
              const selected = item === level;
              return (
                <Pressable
                  key={item}
                  onPress={() => setLevel(item)}
                  style={[
                    styles.chip,
                    { backgroundColor: selected ? '#208AEF' : theme.backgroundElement },
                  ]}>
                  <ThemedText type="small" style={selected && styles.chipTextSelected}>
                    {item}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* For now this opens a test call. Later it will join the matching queue for `level`. */}
        <Pressable style={styles.primaryButton} onPress={() => router.push('/call')}>
          <ThemedText style={styles.primaryButtonText}>Find a partner</ThemedText>
        </Pressable>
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
  section: { gap: Spacing.two },
  levels: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' },
  chip: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.four,
  },
  chipTextSelected: { color: '#ffffff' },
  primaryButton: {
    backgroundColor: '#208AEF',
    paddingVertical: Spacing.three,
    borderRadius: Spacing.four,
    alignItems: 'center',
  },
  primaryButtonText: { color: '#ffffff', fontWeight: '700', fontSize: 18 },
});

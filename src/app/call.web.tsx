import { router } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';

// Web version of the call screen: LiveKit's React Native module does not run in a browser.
export default function CallScreenWeb() {
  return (
    <ThemedView style={styles.container}>
      <ThemedText style={styles.center}>Voice calls work in the SpeakMate phone app only.</ThemedText>
      <Pressable style={styles.button} onPress={() => router.back()}>
        <ThemedText style={styles.buttonText}>Go back</ThemedText>
      </Pressable>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.four, padding: Spacing.four },
  center: { textAlign: 'center' },
  button: {
    backgroundColor: '#3A3F47',
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.four,
    borderRadius: Spacing.five,
  },
  buttonText: { color: '#ffffff', fontWeight: '600' },
});

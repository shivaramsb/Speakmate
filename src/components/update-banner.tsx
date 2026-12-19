import * as Updates from 'expo-updates';
import { useEffect } from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Brand, Spacing } from '@/constants/theme';

// Over-the-air updates (EAS Update). The app checks on start and downloads in the background;
// a new version normally starts the next time the app opens. This banner (on Home, never during a
// call) lets people restart straight away, and also checks again when the app comes back to the
// front, so long-running sessions get fixes too.
export function UpdateBanner() {
  const { isUpdatePending } = Updates.useUpdates();

  useEffect(() => {
    if (!Updates.isEnabled || __DEV__) return;
    const subscription = AppState.addEventListener('change', async (state) => {
      if (state !== 'active') return;
      try {
        const result = await Updates.checkForUpdateAsync();
        if (result.isAvailable) await Updates.fetchUpdateAsync();
      } catch {
        // Offline or the update server is busy: try again next time.
      }
    });
    return () => subscription.remove();
  }, []);

  if (!isUpdatePending) return null;

  return (
    <View style={[styles.banner, { borderColor: Brand.teal }]}>
      <ThemedText type="smallBold">✨ A new version of SpeakMate is ready</ThemedText>
      <Button
        title="Restart now"
        onPress={() => Updates.reloadAsync().catch(() => {})}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { borderWidth: 2, borderRadius: Spacing.three, padding: Spacing.three, gap: Spacing.two },
});

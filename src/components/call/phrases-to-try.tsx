import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getPhrasesToTry } from '@/lib/phrases';

/** "📒 Try to use: …" from your saved phrases. Only you see it. */
export function PhrasesToTry() {
  const theme = useTheme();
  const [phrases, setPhrases] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    getPhrasesToTry().then((list) => active && setPhrases(list));
    return () => {
      active = false;
    };
  }, []);

  if (phrases.length === 0) return null;
  return (
    <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
      <ThemedText type="small" themeColor="textSecondary">
        📒 Try to use your saved phrases (only you see this):
      </ThemedText>
      {phrases.map((p) => (
        <ThemedText key={p} type="smallBold" style={{ color: theme.tint }}>
          “{p}”
        </ThemedText>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { alignSelf: 'stretch', padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.one },
});

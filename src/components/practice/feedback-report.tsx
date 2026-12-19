import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Brand, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Feedback } from '@/lib/ai';

/** The end-of-session report: score, what went well, corrections, useful phrases and a tip. */
export function FeedbackReport({ feedback }: { feedback: Feedback }) {
  const theme = useTheme();
  const score = Math.max(1, Math.min(10, Math.round(feedback.score)));
  const card = [styles.card, { backgroundColor: theme.backgroundElement }];

  return (
    <View style={styles.wrapper}>
      <View style={[card, styles.scoreCard]}>
        <ThemedText type="smallBold" themeColor="textSecondary">
          FLUENCY SCORE
        </ThemedText>
        <ThemedText type="title" style={{ color: theme.tint }}>
          {score}/10
        </ThemedText>
        <ThemedText style={styles.center}>{feedback.summary}</ThemedText>
      </View>

      {feedback.corrections.length > 0 && (
        <View style={card}>
          <ThemedText type="smallBold">✏️ Say it better</ThemedText>
          {feedback.corrections.map((c, i) => (
            <View key={i} style={styles.item}>
              <ThemedText style={styles.original}>{c.original}</ThemedText>
              <ThemedText style={[styles.better, { color: theme.tint }]}>{c.better}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {c.why}
              </ThemedText>
            </View>
          ))}
        </View>
      )}

      {feedback.phrases.length > 0 && (
        <View style={card}>
          <ThemedText type="smallBold">💡 Useful phrases</ThemedText>
          {feedback.phrases.map((p, i) => (
            <View key={i} style={styles.item}>
              <ThemedText type="smallBold">“{p.phrase}”</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {p.meaning}
              </ThemedText>
            </View>
          ))}
        </View>
      )}

      <View style={card}>
        <ThemedText type="smallBold">🎯 Tip for next time</ThemedText>
        <ThemedText>{feedback.tip}</ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: Spacing.three, alignSelf: 'stretch' },
  card: { borderRadius: Spacing.four, padding: Spacing.four, gap: Spacing.two },
  scoreCard: { alignItems: 'center' },
  center: { textAlign: 'center' },
  item: { gap: Spacing.half, marginTop: Spacing.one },
  original: { color: Brand.danger, textDecorationLine: 'line-through' },
  better: { fontWeight: '600' },
});

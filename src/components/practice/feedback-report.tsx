import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Brand, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Feedback } from '@/lib/ai';
import { savePhrase } from '@/lib/phrases';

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
              <SaveButton item={{ kind: 'correction', phrase: c.better, original: c.original, note: c.why }} />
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
              <SaveButton item={{ kind: 'phrase', phrase: p.phrase, note: p.meaning }} />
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

/** "☆ Save" -> "✓ Saved": adds the sentence to My phrases for daily review. */
function SaveButton({ item }: { item: Parameters<typeof savePhrase>[0] }) {
  const theme = useTheme();
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  async function save() {
    setState('saving');
    try {
      await savePhrase(item);
      setState('saved');
    } catch {
      setState('error');
    }
  }

  const label =
    state === 'saved' ? '✓ Saved to My phrases' : state === 'saving' ? 'Saving…' : state === 'error' ? 'Could not save. Tap to retry' : '☆ Save';
  return (
    <Pressable
      accessibilityRole="button"
      disabled={state === 'saving' || state === 'saved'}
      onPress={save}
      hitSlop={8}
      style={[styles.save, { borderColor: state === 'saved' ? theme.tint : theme.backgroundSelected }]}>
      <ThemedText type="small" style={{ color: state === 'error' ? Brand.danger : theme.tint }}>
        {label}
      </ThemedText>
    </Pressable>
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
  save: {
    alignSelf: 'flex-start',
    marginTop: Spacing.one,
    paddingVertical: Spacing.half,
    paddingHorizontal: Spacing.two,
    borderRadius: Spacing.two,
    borderWidth: 1,
  },
});

import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Brand, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { deletePhrase, listPhrases, REVIEW_SIZE, type SavedPhrase } from '@/lib/phrases';
import { getReviewTime, REVIEW_TIMES, setReviewTime, type ReviewTime } from '@/lib/review-reminder';

/** Everything the user saved from feedback reports, with "Review now". */
export default function PhrasesScreen() {
  const theme = useTheme();
  const [phrases, setPhrases] = useState<SavedPhrase[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Ids due for review, worked out when the list loads.
  const [dueIds, setDueIds] = useState<Set<number>>(new Set());

  useFocusEffect(
    useCallback(() => {
      let active = true;
      listPhrases()
        .then((list) => {
          if (!active) return;
          const now = Date.now();
          setPhrases(list);
          setDueIds(new Set(list.filter((p) => new Date(p.due_at).getTime() <= now).map((p) => p.id)));
        })
        .catch(() => active && setError('Could not load your phrases.'));
      return () => {
        active = false;
      };
    }, []),
  );

  const due = dueIds.size;

  async function remove(id: number) {
    setDueIds((ids) => new Set([...ids].filter((x) => x !== id)));
    setPhrases((list) => list?.filter((p) => p.id !== id) ?? null);
    deletePhrase(id).catch(() => setError('Could not delete.'));
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.header}>
          <Button title="‹ Back" variant="link" onPress={() => router.back()} />
          <ThemedText type="subtitle">📒 My phrases</ThemedText>
          {phrases && phrases.length > 0 && (
            <Button
              title={due > 0 ? `Review now (${Math.min(due, REVIEW_SIZE)})` : 'Nothing to review today ✓'}
              disabled={due === 0}
              onPress={() => router.push('/review')}
            />
          )}
          {Platform.OS !== 'web' && phrases && phrases.length > 0 && <ReminderTime />}
          {error && <ThemedText style={styles.error}>{error}</ThemedText>}
        </View>

        {!phrases ? (
          <ActivityIndicator style={styles.loading} />
        ) : (
          <FlatList
            data={phrases}
            keyExtractor={(p) => String(p.id)}
            contentContainerStyle={styles.list}
            ListEmptyComponent={
              <ThemedText themeColor="textSecondary" style={styles.empty}>
                No saved phrases yet. After an AI practice or a call with AI feedback, tap ☆ Save on a correction or a
                useful phrase. We&apos;ll help you review it at the right time so you remember it.
              </ThemedText>
            }
            renderItem={({ item }) => (
              <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
                <View style={styles.flex}>
                  {item.original && <ThemedText style={styles.original}>{item.original}</ThemedText>}
                  <ThemedText style={[styles.phrase, { color: theme.tint }]}>{item.phrase}</ThemedText>
                  {item.note && (
                    <ThemedText type="small" themeColor="textSecondary">
                      {item.note}
                    </ThemedText>
                  )}
                  <ThemedText type="small" themeColor="textSecondary">
                    {'⭐'.repeat(item.box) || 'New'}
                  </ThemedText>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Delete ${item.phrase}`}
                  hitSlop={10}
                  onPress={() => remove(item.id)}>
                  <ThemedText themeColor="textSecondary">✕</ThemedText>
                </Pressable>
              </View>
            )}
          />
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

/** "⏰ Daily reminder: 8 AM · 1 PM · 6 PM · 9 PM · Off" */
function ReminderTime() {
  const theme = useTheme();
  const [time, setTime] = useState<ReviewTime | null>(null);

  useFocusEffect(
    useCallback(() => {
      getReviewTime().then(setTime);
    }, []),
  );

  if (time === null) return null;
  return (
    <View style={styles.reminder}>
      <ThemedText type="small" themeColor="textSecondary">
        ⏰ Review reminder
      </ThemedText>
      <View style={styles.times}>
        {REVIEW_TIMES.map((t) => {
          const selected = t.value === time;
          return (
            <Pressable
              key={t.label}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => {
                setTime(t.value);
                setReviewTime(t.value);
              }}
              style={[styles.time, { backgroundColor: selected ? Brand.teal : theme.backgroundElement }]}>
              <ThemedText type="small" style={selected && styles.selectedText}>
                {t.label}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  safeArea: { flex: 1, maxWidth: MaxContentWidth },
  header: { padding: Spacing.four, paddingBottom: Spacing.two, gap: Spacing.two, alignItems: 'stretch' },
  loading: { marginTop: Spacing.six },
  list: { padding: Spacing.four, paddingTop: Spacing.two, gap: Spacing.two },
  empty: { textAlign: 'center', marginTop: Spacing.five },
  card: { flexDirection: 'row', gap: Spacing.two, padding: Spacing.three, borderRadius: Spacing.three },
  flex: { flex: 1, gap: Spacing.half },
  original: { color: Brand.danger, textDecorationLine: 'line-through' },
  phrase: { fontWeight: '600' },
  error: { color: Brand.danger },
  reminder: { gap: Spacing.one },
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
  time: { paddingVertical: Spacing.one, paddingHorizontal: Spacing.two, borderRadius: Spacing.two },
  selectedText: { color: '#ffffff', fontWeight: '600' },
});

import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { LEVELS } from '@/constants/levels';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { findMatch, leaveQueue } from '@/lib/matching';
import { notifyPartners } from '@/lib/notifications';
import { suspendedUntil } from '@/lib/safety';

const POLL_MS = 3000;
/** If nobody is found by then, alert offline users at this level (rate-limited on the server). */
const ALERT_AFTER_MS = 8000;
/** Offer the AI partner when nobody has been found for this long. */
const AI_OFFER_AFTER_S = 15;

export default function SearchScreen() {
  const { profile } = useAuth();
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [suspended, setSuspended] = useState<string | null>(null);
  const matched = useRef(false);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function poll() {
      try {
        const match = await findMatch();
        if (!active) return;
        if (match) {
          matched.current = true;
          router.replace({ pathname: '/call', params: { matchId: match.matchId } });
          return;
        }
        setError(null);
      } catch (e) {
        if (!active) return;
        const until = suspendedUntil(e);
        if (until) {
          setSuspended(until);
          return; // stop searching
        }
        setError(e instanceof Error ? e.message : 'Connection problem. Retrying…');
      }
      timer = setTimeout(poll, POLL_MS);
    }

    poll();
    const clock = setInterval(() => setSeconds((s) => s + 1), 1000);
    const alert = setTimeout(() => {
      if (active && !matched.current) notifyPartners();
    }, ALERT_AFTER_MS);

    return () => {
      active = false;
      clearTimeout(timer);
      clearInterval(clock);
      clearTimeout(alert);
      if (!matched.current) leaveQueue();
    };
  }, []);

  const levelLabel = LEVELS.find((l) => l.value === profile?.level)?.label ?? '';

  if (suspended) {
    return (
      <ThemedView style={styles.container}>
        <SafeAreaView style={styles.safeArea}>
          <View style={styles.center}>
            <ThemedText type="subtitle" style={styles.text}>
              Your account is paused
            </ThemedText>
            <ThemedText themeColor="textSecondary" style={styles.text}>
              Several people reported problems in calls with you, so matching is paused until {suspended}.
              Please be kind and respectful to your partners.
            </ThemedText>
          </View>
          <Button title="Back" variant="secondary" onPress={() => router.back()} />
        </SafeAreaView>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.center}>
          <ActivityIndicator size="large" />
          <ThemedText type="subtitle" style={styles.text}>
            Finding a partner…
          </ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.text}>
            Looking for {profile?.women_only ? 'women ' : ''}{levelLabel.toLowerCase()} speakers · {seconds}s
          </ThemedText>
          {seconds >= 60 && (
            <ThemedText type="small" themeColor="textSecondary" style={styles.text}>
              Not many people are online right now. Keep waiting or try again later.
            </ThemedText>
          )}
          {error && <ThemedText style={styles.error}>{error}</ThemedText>}
        </View>
        <View style={styles.actions}>
          {seconds >= AI_OFFER_AFTER_S && (
            <Button title="🤖 Practise with AI instead" onPress={() => router.replace('/practice')} />
          )}
          <Button title="Cancel" variant="secondary" onPress={() => router.back()} />
        </View>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1, padding: Spacing.four, justifyContent: 'space-between' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.three },
  text: { textAlign: 'center' },
  error: { color: '#D93636', textAlign: 'center' },
  actions: { gap: Spacing.two },
});

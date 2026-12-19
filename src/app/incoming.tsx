import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Brand, Spacing } from '@/constants/theme';
import { onCallEnded } from '@/lib/friends';
import { endMatch, getPartnerCard } from '@/lib/matching';

/** How long a friend call rings before it stops. */
const RING_MS = 30_000;

/** "Riya is calling" with Accept / Decline. Closes by itself if the caller hangs up or nobody answers. */
export default function IncomingCallScreen() {
  const { matchId } = useLocalSearchParams<{ matchId: string }>();
  const [name, setName] = useState<string | null>(null);
  const [gone, setGone] = useState<string | null>(null);

  useEffect(() => {
    if (!matchId) return;
    getPartnerCard(matchId).then((card) => setName(card?.display_name ?? 'A friend'));
    const stopListening = onCallEnded(matchId, () => setGone('The call has ended.'));
    const timer = setTimeout(() => setGone('Missed call.'), RING_MS);
    return () => {
      stopListening();
      clearTimeout(timer);
    };
  }, [matchId]);

  function answer() {
    router.replace({ pathname: '/call', params: { matchId, direct: 'callee', name: name ?? '' } });
  }

  function decline() {
    if (matchId) endMatch(matchId); // tells the caller straight away
    router.back();
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.center}>
          <View style={[styles.avatar, { backgroundColor: Brand.teal }]}>
            <ThemedText style={styles.avatarText}>{(name ?? '?').slice(0, 1).toUpperCase()}</ThemedText>
          </View>
          <ThemedText type="title" style={styles.text}>
            {name ?? '…'}
          </ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.text}>
            {gone ?? '📞 is calling you on SpeakMate'}
          </ThemedText>
        </View>
        {gone ? (
          <Button title="Close" variant="secondary" onPress={() => router.back()} />
        ) : (
          <View style={styles.row}>
            <Button title="Decline" variant="danger" onPress={decline} style={styles.flex} />
            <Button title="Answer" onPress={answer} style={styles.flex} />
          </View>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1, padding: Spacing.four, justifyContent: 'space-between' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.three },
  avatar: { width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#ffffff', fontSize: 40, lineHeight: 48, fontWeight: '700' },
  text: { textAlign: 'center' },
  row: { flexDirection: 'row', gap: Spacing.three },
  flex: { flex: 1 },
});

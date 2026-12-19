import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { BottomTabInset, Brand, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { listFriends, onNewMessages, removeFriend, respondFriendRequest, type FriendRow } from '@/lib/friends';

function timeAgo(iso: string | null) {
  if (!iso) return '';
  const minutes = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return new Date(iso).toLocaleDateString();
}

export default function FriendsScreen() {
  const theme = useTheme();
  const { session } = useAuth();
  const me = session?.user.id;
  const [rows, setRows] = useState<FriendRow[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    listFriends()
      .then(setRows)
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load friends.'));
  }, []);

  // Refresh when the tab is shown, and live when a message arrives.
  useFocusEffect(load);
  useEffect(() => (me ? onNewMessages(me, load) : undefined), [me, load]);

  async function act(id: string, action: () => Promise<void>) {
    setBusy(id);
    setError(null);
    try {
      await action();
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    }
    setBusy(null);
  }

  const incoming = rows?.filter((r) => r.status === 'pending' && !r.requested_by_me) ?? [];
  const sent = rows?.filter((r) => r.status === 'pending' && r.requested_by_me) ?? [];
  const friends = rows?.filter((r) => r.status === 'accepted') ?? [];
  const card = [styles.card, { backgroundColor: theme.backgroundElement }];

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <ThemedText type="title">Friends</ThemedText>
          <Button title="📜 Call history: add or call past partners" variant="secondary" onPress={() => router.push('/history')} />
          {error && <ThemedText style={styles.error}>{error}</ThemedText>}
          {rows === null && <ActivityIndicator />}

          {incoming.length > 0 && (
            <View style={styles.section}>
              <ThemedText type="smallBold">Friend requests</ThemedText>
              {incoming.map((r) => (
                <View key={r.friend_id} style={card}>
                  <ThemedText type="smallBold">{r.display_name} wants to be friends</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    Friends can message and call each other. Only accept people you felt safe talking with.
                  </ThemedText>
                  <View style={styles.row}>
                    <Button
                      title="Accept"
                      style={styles.flex}
                      loading={busy === r.friend_id}
                      disabled={busy !== null}
                      onPress={() => act(r.friend_id, () => respondFriendRequest(r.friend_id, true))}
                    />
                    <Button
                      title="Decline"
                      variant="secondary"
                      style={styles.flex}
                      disabled={busy !== null}
                      onPress={() => act(r.friend_id, () => respondFriendRequest(r.friend_id, false))}
                    />
                  </View>
                </View>
              ))}
            </View>
          )}

          {rows !== null && friends.length === 0 && incoming.length === 0 && (
            <View style={card}>
              <ThemedText type="smallBold">No friends yet</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                After a good call, tap “Add as friend”. When they accept, you can message each other and call again
                anytime.
              </ThemedText>
            </View>
          )}

          {friends.length > 0 && (
            <View style={styles.section}>
              {friends.map((r) => (
                <Pressable
                  key={r.friend_id}
                  accessibilityRole="button"
                  onPress={() =>
                    router.push({ pathname: '/chat', params: { friendId: r.friend_id, name: r.display_name } })
                  }
                  style={({ pressed }) => [...card, styles.friend, { opacity: pressed ? 0.8 : 1 }]}>
                  <View style={[styles.avatar, { backgroundColor: Brand.teal }]}>
                    <ThemedText style={styles.avatarText}>{r.display_name.slice(0, 1).toUpperCase()}</ThemedText>
                  </View>
                  <View style={styles.flex}>
                    <ThemedText type="smallBold">{r.display_name}</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                      {r.last_message ? `${r.last_message_mine ? 'You: ' : ''}${r.last_message}` : 'Say hello 👋'}
                    </ThemedText>
                  </View>
                  <View style={styles.meta}>
                    <ThemedText type="small" themeColor="textSecondary">
                      {timeAgo(r.last_message_at)}
                    </ThemedText>
                    {r.unread > 0 && (
                      <View style={[styles.badge, { backgroundColor: Brand.coral }]}>
                        <ThemedText type="small" style={styles.badgeText}>
                          {r.unread > 9 ? '9+' : r.unread}
                        </ThemedText>
                      </View>
                    )}
                  </View>
                </Pressable>
              ))}
            </View>
          )}

          {sent.length > 0 && (
            <View style={styles.section}>
              <ThemedText type="smallBold">Requests you sent</ThemedText>
              {sent.map((r) => (
                <View key={r.friend_id} style={[...card, styles.friend]}>
                  <ThemedText style={styles.flex}>{r.display_name}</ThemedText>
                  <Button
                    title="Cancel"
                    variant="link"
                    loading={busy === r.friend_id}
                    disabled={busy !== null}
                    onPress={() => act(r.friend_id, () => removeFriend(r.friend_id))}
                  />
                </View>
              ))}
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  safeArea: { flex: 1, maxWidth: MaxContentWidth },
  content: { gap: Spacing.four, padding: Spacing.four, paddingBottom: BottomTabInset + Spacing.three },
  section: { gap: Spacing.two },
  card: { borderRadius: Spacing.four, padding: Spacing.three, gap: Spacing.two },
  row: { flexDirection: 'row', gap: Spacing.two },
  flex: { flex: 1 },
  friend: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#ffffff', fontWeight: '700', fontSize: 18 },
  meta: { alignItems: 'flex-end', gap: Spacing.one },
  badge: { minWidth: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  badgeText: { color: '#ffffff', fontWeight: '700' },
  error: { color: Brand.danger },
});

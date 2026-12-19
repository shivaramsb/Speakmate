import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Brand, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { sendFriendRequest, startFriendCall } from '@/lib/friends';
import { getCallHistory, type HistoryItem } from '@/lib/history';
import { blockUser } from '@/lib/safety';

/** "Today, 7:42 PM" / "Yesterday, 9:10 AM" / "12 Dec, 6:05 PM" */
function when(iso: string): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return `Today, ${time}`;
  if (d.toDateString() === yesterday.toDateString()) return `Yesterday, ${time}`;
  return `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${time}`;
}

/** Past calls: partner, talk time and topics, with Call again / Add friend / Block. */
export default function HistoryScreen() {
  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      getCallHistory()
        .then((list) => active && setItems(list))
        .catch(() => active && setError('Could not load your call history.'));
      return () => {
        active = false;
      };
    }, []),
  );

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.header}>
          <Button title="‹ Back" variant="link" onPress={() => router.back()} />
          <ThemedText type="subtitle">📜 Call history</ThemedText>
          {error && <ThemedText style={styles.error}>{error}</ThemedText>}
        </View>
        {!items ? (
          <ActivityIndicator style={styles.loading} />
        ) : (
          <FlatList
            data={items}
            keyExtractor={(i) => i.match_id}
            contentContainerStyle={styles.list}
            ListEmptyComponent={
              <ThemedText themeColor="textSecondary" style={styles.empty}>
                No calls yet. Your calls will show up here, so you can add good partners as friends and call them
                again.
              </ThemedText>
            }
            renderItem={({ item }) => (
              <HistoryRow
                item={item}
                onBlocked={() => setItems((list) => list?.filter((x) => x.partner_id !== item.partner_id) ?? null)}
                onRequested={() =>
                  setItems(
                    (list) =>
                      list?.map((x) =>
                        x.partner_id === item.partner_id ? { ...x, can_add_friend: false, friend_status: 'pending' } : x,
                      ) ?? null,
                  )
                }
              />
            )}
          />
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

function HistoryRow({
  item,
  onBlocked,
  onRequested,
}: {
  item: HistoryItem;
  onBlocked: () => void;
  onRequested: () => void;
}) {
  const theme = useTheme();
  const [busy, setBusy] = useState<'call' | 'add' | 'block' | null>(null);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isFriend = item.friend_status === 'accepted';

  async function run(kind: 'call' | 'add' | 'block', action: () => Promise<void>) {
    setBusy(kind);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    }
    setBusy(null);
  }

  return (
    <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
      <View style={styles.top}>
        <View style={[styles.avatar, { backgroundColor: isFriend ? Brand.teal : Brand.coral }]}>
          <ThemedText style={styles.avatarText}>{item.partner_name.slice(0, 1).toUpperCase()}</ThemedText>
        </View>
        <View style={styles.flex}>
          <ThemedText type="smallBold">
            {item.partner_name}
            {isFriend ? '  👥' : ''}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {when(item.started_at)} · {item.minutes} min · {item.kind === 'friend' ? 'friend call' : 'random call'}
          </ThemedText>
        </View>
      </View>

      {item.topics.length > 0 && (
        <ThemedText type="small" themeColor="textSecondary">
          💬 {item.topics.join(' · ')}
        </ThemedText>
      )}

      {confirmBlock ? (
        <View style={styles.actions}>
          <ThemedText type="small" style={styles.flex}>
            Block {item.partner_name}? You won&apos;t be matched or in contact again.
          </ThemedText>
          <Button title="Cancel" variant="link" onPress={() => setConfirmBlock(false)} />
          <Button
            title="Block"
            variant="danger"
            loading={busy === 'block'}
            onPress={() =>
              run('block', async () => {
                await blockUser(item.match_id);
                onBlocked();
              })
            }
          />
        </View>
      ) : (
        <View style={styles.actions}>
          {isFriend && (
            <Button
              title="📞 Call again"
              loading={busy === 'call'}
              style={styles.flex}
              onPress={() =>
                run('call', async () => {
                  const matchId = await startFriendCall(item.partner_id);
                  router.push({ pathname: '/call', params: { matchId, direct: 'caller', name: item.partner_name } });
                })
              }
            />
          )}
          {isFriend && (
            <Button
              title="💬"
              variant="secondary"
              accessibilityLabel={`Message ${item.partner_name}`}
              onPress={() =>
                router.push({ pathname: '/chat', params: { friendId: item.partner_id, name: item.partner_name } })
              }
            />
          )}
          {item.can_add_friend && (
            <Button
              title="👥 Add friend"
              variant="secondary"
              loading={busy === 'add'}
              style={styles.flex}
              onPress={() =>
                run('add', async () => {
                  await sendFriendRequest(item.match_id, item.partner_id);
                  onRequested();
                })
              }
            />
          )}
          {item.friend_status === 'pending' && (
            <ThemedText type="small" themeColor="textSecondary" style={styles.flex}>
              Friend request pending
            </ThemedText>
          )}
          {!isFriend && !item.can_add_friend && item.friend_status !== 'pending' && <View style={styles.flex} />}
          <Button title="🚫 Block" variant="link" onPress={() => setConfirmBlock(true)} />
        </View>
      )}
      {error && <ThemedText style={styles.error}>{error}</ThemedText>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  safeArea: { flex: 1, maxWidth: MaxContentWidth },
  header: { padding: Spacing.four, paddingBottom: Spacing.two, gap: Spacing.one, alignItems: 'flex-start' },
  loading: { marginTop: Spacing.six },
  list: { padding: Spacing.four, paddingTop: Spacing.two, gap: Spacing.two },
  empty: { textAlign: 'center', marginTop: Spacing.five },
  card: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.two },
  top: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#ffffff', fontWeight: '700' },
  flex: { flex: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  error: { color: Brand.danger },
});

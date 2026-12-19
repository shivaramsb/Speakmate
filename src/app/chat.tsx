import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ReportForm } from '@/components/call/report-form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Brand, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import {
  friendTakesCalls,
  getMessages,
  listFriends,
  markRead,
  onNewMessages,
  removeFriend,
  sendMessage,
  startFriendCall,
  type FriendRow,
  type Message,
} from '@/lib/friends';
import { blockUser } from '@/lib/safety';

/** Looks like a phone number, email or social account: worth a second thought before sending. */
const CONTACT_INFO = /(\+?\d[\d\s-]{8,}\d)|(@[a-z0-9_.]{3,})|([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})|\b(whatsapp|insta(gram)?|snap(chat)?|telegram|facebook|upi|paytm|gpay)\b/i;

export default function ChatScreen() {
  const theme = useTheme();
  const { session } = useAuth();
  const me = session?.user.id ?? '';
  const { friendId, name: nameParam } = useLocalSearchParams<{ friendId: string; name?: string }>();

  const [friend, setFriend] = useState<FriendRow | null | undefined>(undefined); // undefined = loading
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [warned, setWarned] = useState(false); // contact-info warning shown for this draft
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<'none' | 'open' | 'report' | 'confirm-block' | 'confirm-unfriend'>('none');
  const [calling, setCalling] = useState(false);
  const [takesCalls, setTakesCalls] = useState(true);

  const name = friend?.display_name ?? nameParam ?? 'Friend';

  // Load the friendship and the latest messages, and mark them read.
  useEffect(() => {
    if (!friendId || !me) return;
    let active = true;
    (async () => {
      try {
        const rows = await listFriends();
        const row = rows.find((r) => r.friend_id === friendId && r.status === 'accepted') ?? null;
        if (!active) return;
        setFriend(row);
        if (row) {
          setMessages(await getMessages(me, friendId));
          friendTakesCalls(friendId).then((ok) => active && setTakesCalls(ok));
          markRead(friendId);
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'Could not load the chat.');
      }
    })();
    return () => {
      active = false;
    };
  }, [friendId, me]);

  // New messages from this friend appear live.
  useEffect(() => {
    if (!me || !friendId) return;
    return onNewMessages(me, (m) => {
      if (m.sender_id !== friendId) return;
      setMessages((list) => (list.some((x) => x.id === m.id) ? list : [...list, m]));
      markRead(friendId);
    });
  }, [me, friendId]);

  const send = useCallback(async () => {
    const body = draft.trim();
    if (!body || !friendId) return;
    if (!warned && CONTACT_INFO.test(body)) {
      setWarned(true);
      return;
    }
    setSending(true);
    setError(null);
    try {
      const saved = await sendMessage(friendId, body);
      setMessages((list) => [
        ...list,
        { id: saved.id, sender_id: me, recipient_id: friendId, body, created_at: saved.created_at, read_at: null },
      ]);
      setDraft('');
      setWarned(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send.');
    }
    setSending(false);
  }, [draft, friendId, me, warned]);

  async function call() {
    if (!friendId) return;
    setCalling(true);
    setError(null);
    try {
      const matchId = await startFriendCall(friendId);
      router.push({ pathname: '/call', params: { matchId, direct: 'caller', name } });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the call.');
    }
    setCalling(false);
  }

  async function block() {
    if (!friend?.match_id) return;
    try {
      await blockUser(friend.match_id);
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not block.');
    }
  }

  async function unfriend() {
    if (!friendId) return;
    try {
      await removeFriend(friendId);
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove friend.');
    }
  }

  if (menu === 'report' && friend?.match_id) {
    return (
      <ThemedView style={styles.container}>
        <SafeAreaView style={styles.safeArea}>
          <ReportForm
            matchId={friend.match_id}
            partnerName={name}
            onDone={() => router.back()} // reporting also blocks, which ends the friendship
            onCancel={() => setMenu('none')}
          />
        </SafeAreaView>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Button title="‹" variant="link" onPress={() => router.back()} style={styles.headerButton} />
          <ThemedText type="subtitle" style={styles.flex} numberOfLines={1}>
            {name}
          </ThemedText>
          {friend && takesCalls && <Button title="📞 Call" onPress={call} loading={calling} style={styles.callButton} />}
          {friend && (
            <Button title="⋯" variant="link" onPress={() => setMenu(menu === 'open' ? 'none' : 'open')} style={styles.headerButton} />
          )}
        </View>

        {menu !== 'none' && (
          <View style={[styles.menu, { backgroundColor: theme.backgroundElement }]}>
            {menu === 'open' && (
              <>
                <Button title={`Remove ${name} from friends`} variant="secondary" onPress={() => setMenu('confirm-unfriend')} />
                <Button title={`Block ${name}`} variant="secondary" onPress={() => setMenu('confirm-block')} />
                <Button
                  title="Report"
                  variant="danger"
                  disabled={!friend?.match_id}
                  onPress={() => setMenu('report')}
                />
              </>
            )}
            {menu === 'confirm-unfriend' && (
              <>
                <ThemedText>Remove {name}? You will not be able to message or call each other.</ThemedText>
                <Button title="Remove" variant="danger" onPress={unfriend} />
                <Button title="Cancel" variant="link" onPress={() => setMenu('none')} />
              </>
            )}
            {menu === 'confirm-block' && (
              <>
                <ThemedText>
                  Block {name}? You will not be friends, and you will never be matched or able to contact each other.
                </ThemedText>
                <Button title="Block" variant="danger" onPress={block} />
                <Button title="Cancel" variant="link" onPress={() => setMenu('none')} />
              </>
            )}
          </View>
        )}

        {friend === undefined ? (
          <View style={styles.center}>
            <ActivityIndicator />
          </View>
        ) : friend === null ? (
          <View style={styles.center}>
            <ThemedText themeColor="textSecondary" style={styles.textCenter}>
              You are not friends with {name} anymore, so you can&apos;t message each other.
            </ThemedText>
          </View>
        ) : (
          <KeyboardAvoidingView
            style={styles.flex}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}>
            <FlatList
              inverted
              data={[...messages].reverse()}
              keyExtractor={(m) => String(m.id)}
              contentContainerStyle={styles.list}
              ListFooterComponent={
                <View style={[styles.safety, { backgroundColor: theme.backgroundElement }]}>
                  <ThemedText type="small" themeColor="textSecondary" style={styles.textCenter}>
                    🛡️ Stay safe: never share your phone number, address, social media or money details. Links are
                    not allowed. Use ⋯ to block or report. Messages are deleted after 90 days.
                  </ThemedText>
                </View>
              }
              renderItem={({ item }) => {
                const mine = item.sender_id === me;
                return (
                  <View
                    style={[
                      styles.bubble,
                      mine ? [styles.mine, { backgroundColor: Brand.teal }] : [styles.theirs, { backgroundColor: theme.backgroundElement }],
                    ]}>
                    <ThemedText style={mine ? styles.mineText : undefined}>{item.body}</ThemedText>
                    <ThemedText type="small" style={[styles.time, mine ? styles.mineTime : { color: theme.textSecondary }]}>
                      {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </ThemedText>
                  </View>
                );
              }}
            />

            {warned && (
              <ThemedText type="small" style={[styles.warning, { backgroundColor: theme.backgroundElement }]}>
                ⚠️ This looks like contact details. Only share them with people you know and trust. Tap Send again to
                send anyway.
              </ThemedText>
            )}
            {error && <ThemedText style={styles.error}>{error}</ThemedText>}

            <View style={styles.inputRow}>
              <TextInput
                value={draft}
                onChangeText={(text) => {
                  setDraft(text);
                  setWarned(false);
                }}
                placeholder="Write a message…"
                placeholderTextColor={theme.textSecondary}
                multiline
                maxLength={1000}
                style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]}
              />
              <Button title="Send" onPress={send} loading={sending} disabled={!draft.trim()} />
            </View>
          </KeyboardAvoidingView>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  safeArea: { flex: 1, maxWidth: MaxContentWidth, paddingHorizontal: Spacing.three, gap: Spacing.two },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingTop: Spacing.two },
  headerButton: { minHeight: 40, paddingHorizontal: Spacing.two },
  callButton: { minHeight: 40, paddingHorizontal: Spacing.three },
  menu: { borderRadius: Spacing.four, padding: Spacing.three, gap: Spacing.two },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.four },
  textCenter: { textAlign: 'center' },
  list: { gap: Spacing.two, paddingVertical: Spacing.two },
  safety: { borderRadius: Spacing.three, padding: Spacing.three, marginBottom: Spacing.two },
  bubble: { maxWidth: '80%', borderRadius: Spacing.four, paddingVertical: Spacing.two, paddingHorizontal: Spacing.three, gap: 2 },
  mine: { alignSelf: 'flex-end', borderBottomRightRadius: Spacing.one },
  theirs: { alignSelf: 'flex-start', borderBottomLeftRadius: Spacing.one },
  mineText: { color: '#ffffff' },
  time: { fontSize: 11, alignSelf: 'flex-end' },
  mineTime: { color: 'rgba(255,255,255,0.75)' },
  warning: { borderRadius: Spacing.three, padding: Spacing.two },
  error: { color: Brand.danger, textAlign: 'center' },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.two, paddingVertical: Spacing.two },
  input: { flex: 1, minHeight: 48, maxHeight: 120, paddingHorizontal: Spacing.three, paddingVertical: 12, borderRadius: Spacing.three, fontSize: 16 },
});

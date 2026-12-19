import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { LEVELS } from '@/constants/levels';
import { Brand, MaxContentWidth, Spacing } from '@/constants/theme';
import { TOPICS } from '@/constants/topics';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import {
  acceptRoomRules,
  createGroupRoom,
  DESCRIPTION_MAX,
  GROUP_MAX,
  hasAcceptedRoomRules,
  joinGroupRoom,
  listGroupRooms,
  NAME_MAX,
  NAME_MIN,
  reportGroupRoom,
  ROOM_RULES,
  type GroupRoom,
  type RoomVisibility,
} from '@/lib/groups';

const REFRESH_MS = 8000;

function pickTopics(list: readonly string[], count: number): string[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}

/** Open English-club rooms at my level, and "Start a room" with a custom name. */
export default function GroupsScreen() {
  const theme = useTheme();
  const { profile } = useAuth();
  const level = profile?.level ?? 'beginner';
  const levelLabel = LEVELS.find((l) => l.value === level)?.label ?? '';
  const [rooms, setRooms] = useState<GroupRoom[] | null>(null);
  const [creating, setCreating] = useState<{ ideas: string[] } | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<RoomVisibility>('public');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Runs the action after the rules are accepted (asked once per device).
  const [pendingRules, setPendingRules] = useState<(() => void) | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);

  const reload = useCallback(
    () =>
      listGroupRooms()
        .then(setRooms)
        .catch(() => setError('Could not load rooms.')),
    [],
  );

  useFocusEffect(
    useCallback(() => {
      reload();
      const timer = setInterval(reload, REFRESH_MS);
      return () => clearInterval(timer);
    }, [reload]),
  );

  async function withRules(action: () => void) {
    if (await hasAcceptedRoomRules()) action();
    else setPendingRules(() => action);
  }

  async function enter(key: string, action: () => Promise<string>) {
    setBusy(key);
    setError(null);
    try {
      const roomId = await action();
      setCreating(null);
      setName('');
      setDescription('');
      router.push({ pathname: '/group', params: { roomId } });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
      reload();
    }
    setBusy(null);
  }

  async function reportRoom(room: GroupRoom) {
    setMenuFor(null);
    try {
      await reportGroupRoom(room.room_id, 'other');
      setRooms((list) => list?.filter((r) => r.room_id !== room.room_id) ?? null);
      setError('Thanks. We hid this room for you and our team will check it.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not report.');
    }
  }

  const nameLength = name.trim().length;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Button title="‹ Back" variant="link" onPress={() => router.back()} />
            <ThemedText type="subtitle">👨‍👩‍👧 Group rooms</ThemedText>
            <ThemedText themeColor="textSecondary">
              An English club: 3–5 {levelLabel.toLowerCase()} speakers talk together. Join a room, or start your own
              and your friends get a notification.
            </ThemedText>
          </View>

          {error && <ThemedText style={styles.error}>{error}</ThemedText>}

          {creating ? (
            <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
              <ThemedText type="smallBold">Start a room</ThemedText>
              <TextField
                label={`Room name (${nameLength}/${NAME_MAX})`}
                value={name}
                onChangeText={setName}
                placeholder="e.g. Cricket fans 🏏 or Job interview practice"
                maxLength={NAME_MAX}
              />
              <ThemedText type="small" themeColor="textSecondary">
                Or pick an idea:
              </ThemedText>
              <View style={styles.chips}>
                {creating.ideas.map((idea) => (
                  <Pressable
                    key={idea}
                    onPress={() => setName(idea.slice(0, NAME_MAX))}
                    style={[styles.chip, { backgroundColor: theme.background }]}>
                    <ThemedText type="small">{idea}</ThemedText>
                  </Pressable>
                ))}
                <Pressable
                  onPress={() => setCreating({ ideas: pickTopics(TOPICS[level], 3) })}
                  style={[styles.chip, { backgroundColor: theme.background }]}>
                  <ThemedText type="small">🔀 More</ThemedText>
                </Pressable>
              </View>
              <TextField
                label="What will you talk about? (optional)"
                value={description}
                onChangeText={setDescription}
                placeholder="e.g. Share your favourite match and why"
                maxLength={DESCRIPTION_MAX}
                multiline
              />
              <ThemedText type="small" themeColor="textSecondary">
                Who can join?
              </ThemedText>
              <View style={styles.chips}>
                {(['public', 'friends'] as const).map((v) => (
                  <Pressable
                    key={v}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: visibility === v }}
                    onPress={() => setVisibility(v)}
                    style={[styles.chip, { backgroundColor: visibility === v ? Brand.teal : theme.background }]}>
                    <ThemedText type="small" style={visibility === v && styles.selectedText}>
                      {v === 'public' ? `🌍 Everyone at ${levelLabel.toLowerCase()} level` : '👥 Only my friends'}
                    </ThemedText>
                  </Pressable>
                ))}
              </View>
              <Button
                title="Start room"
                loading={busy === 'create'}
                disabled={nameLength < NAME_MIN || busy !== null}
                onPress={() =>
                  withRules(() => enter('create', () => createGroupRoom(name.trim(), description.trim(), visibility)))
                }
              />
              <Button title="Cancel" variant="link" onPress={() => setCreating(null)} />
              <ThemedText type="small" themeColor="textSecondary">
                Keep names friendly: no links, phone numbers, social accounts or dating words.
              </ThemedText>
            </View>
          ) : (
            <Button title="➕ Start a room" onPress={() => setCreating({ ideas: pickTopics(TOPICS[level], 3) })} />
          )}

          <ThemedText type="smallBold">Open rooms</ThemedText>
          {!rooms ? (
            <ActivityIndicator />
          ) : rooms.length === 0 ? (
            <ThemedText themeColor="textSecondary" style={styles.empty}>
              No rooms open at your level right now. Start one: your friends will get a notification!
            </ThemedText>
          ) : (
            rooms.map((room) => (
              <View key={room.room_id} style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
                <View style={styles.titleRow}>
                  <ThemedText type="smallBold" style={styles.flex}>
                    {room.name}
                  </ThemedText>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Room options"
                    hitSlop={10}
                    onPress={() => setMenuFor(menuFor === room.room_id ? null : room.room_id)}>
                    <ThemedText themeColor="textSecondary">⋯</ThemedText>
                  </Pressable>
                </View>
                {room.description && (
                  <ThemedText type="small" themeColor="textSecondary">
                    {room.description}
                  </ThemedText>
                )}
                <View style={styles.badges}>
                  {room.visibility === 'friends' && <Badge text="👥 Friends" />}
                  {room.women_only && <Badge text="🚺 Women only" />}
                  {room.host_name && <Badge text={`Host: ${room.host_name}`} />}
                </View>
                <ThemedText type="small" themeColor="textSecondary">
                  👥 {room.members}/{GROUP_MAX} · {room.names.join(', ')}
                </ThemedText>
                {menuFor === room.room_id ? (
                  <Button title="⚠️ Report this room" variant="secondary" onPress={() => reportRoom(room)} />
                ) : (
                  <Button
                    title={busy === room.room_id ? 'Joining…' : 'Join'}
                    disabled={busy !== null}
                    onPress={() =>
                      withRules(() =>
                        enter(room.room_id, async () => {
                          await joinGroupRoom(room.room_id);
                          return room.room_id;
                        }),
                      )
                    }
                  />
                )}
              </View>
            ))
          )}
        </ScrollView>
      </SafeAreaView>

      <Modal transparent animationType="fade" visible={pendingRules !== null} onRequestClose={() => setPendingRules(null)}>
        <View style={styles.backdrop}>
          <ThemedView style={styles.sheet}>
            <ThemedText type="subtitle">Room rules</ThemedText>
            {ROOM_RULES.map((rule) => (
              <ThemedText key={rule}>{rule}</ThemedText>
            ))}
            <Button
              title="I agree"
              onPress={async () => {
                const action = pendingRules;
                setPendingRules(null);
                await acceptRoomRules();
                action?.();
              }}
            />
            <Button title="Not now" variant="link" onPress={() => setPendingRules(null)} />
          </ThemedView>
        </View>
      </Modal>
    </ThemedView>
  );
}

function Badge({ text }: { text: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.badge, { backgroundColor: theme.background }]}>
      <ThemedText type="small">{text}</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  safeArea: { flex: 1, maxWidth: MaxContentWidth },
  content: { padding: Spacing.four, gap: Spacing.three },
  header: { gap: Spacing.one, alignItems: 'flex-start' },
  card: { borderRadius: Spacing.three, padding: Spacing.three, gap: Spacing.two },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  flex: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: { paddingVertical: Spacing.one, paddingHorizontal: Spacing.two, borderRadius: Spacing.two },
  selectedText: { color: '#ffffff', fontWeight: '600' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
  badge: { paddingVertical: 2, paddingHorizontal: Spacing.two, borderRadius: Spacing.two },
  empty: { textAlign: 'center', marginVertical: Spacing.three },
  error: { color: Brand.danger },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: Spacing.four },
  sheet: { borderRadius: Spacing.four, padding: Spacing.four, gap: Spacing.three, maxWidth: 480, width: '100%', alignSelf: 'center' },
});

import {
  useAudioPlayback,
  useDataChannel,
  useIsSpeaking,
  useLocalParticipant,
  useParticipants,
} from '@livekit/components-react';
import { router, useLocalSearchParams } from 'expo-router';
import { RemoteParticipant, type Participant } from 'livekit-client';
import { useCallback, useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { RoomProps } from '@/components/call/call-screen';
import { ReportForm } from '@/components/call/report-form';
import { TopicCard } from '@/components/call/topic-card';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import type { Level } from '@/constants/levels';
import { Brand, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import {
  blockGroupMember,
  getGroupInfo,
  getGroupToken,
  GROUP_HEARTBEAT_MS,
  GROUP_MAX,
  groupHeartbeat,
  leaveGroupRoom,
  muteGroupMember,
  REACTIONS,
  removeGroupMember,
  reportGroupMember,
  setGroupLocked,
  SIGNAL,
  type GroupInfo,
} from '@/lib/groups';
import { formatDuration, xpForCall } from '@/lib/progress';

type Props = {
  prepare?: () => Promise<void>;
  cleanup?: () => void;
  Room: ComponentType<RoomProps>;
};

type Ended = { message: string; seconds: number };

/** Talk more than this share of the time (with 3+ people, after 3 minutes) -> a gentle nudge. */
const NUDGE_SHARE = 0.5;
const NUDGE_AFTER_SECONDS = 180;

/** A group room: up to 5 people, shared topics, hands, reactions and safety tools. */
export function GroupRoomScreen({ prepare, cleanup, Room }: Props) {
  const { roomId } = useLocalSearchParams<{ roomId: string }>();
  const { profile, session } = useAuth();
  const me = session?.user.id ?? '';
  const [connection, setConnection] = useState<{ url: string; token: string } | null>(null);
  const [info, setInfo] = useState<GroupInfo | null>(null);
  const [ended, setEnded] = useState<Ended | null>(null);
  const [reporting, setReporting] = useState<{ id: string; name: string } | null>(null);
  const endedRef = useRef(false);
  const joinedAt = useRef<number | null>(null);

  const finish = useCallback(
    (message: string) => {
      if (endedRef.current) return;
      endedRef.current = true;
      const seconds = joinedAt.current ? (Date.now() - joinedAt.current) / 1000 : 0;
      setEnded({ message, seconds });
      if (roomId) leaveGroupRoom(roomId);
    },
    [roomId],
  );

  const refreshInfo = useCallback(() => {
    if (!roomId) return;
    getGroupInfo(roomId)
      .then((d) => d && setInfo(d))
      .catch(() => {});
  }, [roomId]);

  // Connect once.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (!roomId) throw new Error('No room to join.');
        await prepare?.();
        const [token, details] = await Promise.all([getGroupToken(roomId), getGroupInfo(roomId)]);
        if (!active) return;
        joinedAt.current = Date.now();
        setInfo(details);
        setConnection(token);
      } catch (e) {
        if (active) finish(e instanceof Error ? e.message : 'Could not join the room.');
      }
    })();
    return () => {
      active = false;
      cleanup?.();
      if (roomId && !endedRef.current) leaveGroupRoom(roomId);
    };
    // Run once when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // "I'm still here" + fresh room details. Stops if the server says I'm out (e.g. removed).
  useEffect(() => {
    if (!roomId || !connection) return;
    const timer = setInterval(async () => {
      const stillIn = await groupHeartbeat(roomId).catch(() => true);
      if (!stillIn) return finish('You are no longer in this room.');
      refreshInfo();
    }, GROUP_HEARTBEAT_MS);
    return () => clearInterval(timer);
  }, [roomId, connection, finish, refreshInfo]);

  if (reporting && roomId) {
    return (
      <ThemedView style={styles.container}>
        <SafeAreaView style={styles.container}>
          <ReportForm
            partnerName={reporting.name}
            submit={async (reason, details) => {
              await reportGroupMember(roomId, reporting.id, reason, details);
            }}
            onDone={() => setReporting(null)}
            onCancel={() => setReporting(null)}
          />
        </SafeAreaView>
      </ThemedView>
    );
  }

  if (ended) {
    const xp = xpForCall(ended.seconds);
    return (
      <Centered>
        <ThemedText type="subtitle" style={styles.center}>
          {ended.message}
        </ThemedText>
        {ended.seconds >= 60 && (
          <View style={styles.summary}>
            <ThemedText style={styles.center}>You practised for {formatDuration(ended.seconds)}</ThemedText>
            {xp > 0 && (
              <ThemedText type="subtitle" themeColor="accent" style={styles.center}>
                +{xp} XP
              </ThemedText>
            )}
          </View>
        )}
        <Button title="Back to rooms" onPress={() => router.back()} />
      </Centered>
    );
  }

  if (!connection || !info) {
    return (
      <Centered>
        <ActivityIndicator size="large" />
        <ThemedText style={styles.center}>Joining the room…</ThemedText>
      </Centered>
    );
  }

  return (
    <Room
      url={connection.url}
      token={connection.token}
      onEnd={async () => {
        if (endedRef.current) return;
        // Disconnected without pressing Leave: removed by the host/reports, or the connection dropped.
        const stillIn = await groupHeartbeat(roomId).catch(() => true);
        finish(stillIn ? 'The connection was lost. You can join again from the rooms list.' : 'You were removed from this room.');
      }}
      onError={(message) => finish(message)}>
      <GroupControls
        roomId={roomId}
        me={me}
        info={info}
        level={profile?.level ?? 'beginner'}
        onLeave={() => finish('You left the room. Nice practice! 🎉')}
        onReport={(id, name) => setReporting({ id, name })}
        onChanged={refreshInfo}
      />
    </Room>
  );
}

function GroupControls({
  roomId,
  me,
  info,
  level,
  onLeave,
  onReport,
  onChanged,
}: {
  roomId: string;
  me: string;
  info: GroupInfo;
  level: Level;
  onLeave: () => void;
  onReport: (id: string, name: string) => void;
  onChanged: () => void;
}) {
  const theme = useTheme();
  const participants = useParticipants();
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();
  const isHost = info.host_id === me;
  const count = participants.length;

  // Raised hands (identity -> when) and recent reactions (identity -> emoji), shared over LiveKit data.
  const [hands, setHands] = useState<Record<string, number>>({});
  const [reactions, setReactions] = useState<Record<string, string>>({});
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const applySignal = useCallback((identity: string, code: number) => {
    if (code === SIGNAL.handUp) setHands((h) => ({ ...h, [identity]: Date.now() }));
    else if (code === SIGNAL.handDown) {
      setHands((h) => {
        const next = { ...h };
        delete next[identity];
        return next;
      });
    } else if (code >= SIGNAL.reactionBase && code < SIGNAL.reactionBase + REACTIONS.length) {
      setReactions((r) => ({ ...r, [identity]: REACTIONS[code - SIGNAL.reactionBase] }));
      clearTimeout(timers.current[identity]);
      timers.current[identity] = setTimeout(
        () =>
          setReactions((r) => {
            const next = { ...r };
            delete next[identity];
            return next;
          }),
        3000,
      );
    }
  }, []);

  const { send } = useDataChannel('room', (msg) => {
    const code = msg.payload[0];
    const from = msg.from?.identity;
    if (from && typeof code === 'number') applySignal(from, code);
  });

  function signal(code: number) {
    applySignal(me, code);
    send(Uint8Array.of(code), { reliable: true }).catch(() => {});
  }

  // Talk time per person (seconds), for the balance nudge.
  const talk = useRef<Record<string, number>>({});
  const [nudge, setNudge] = useState(false);
  useEffect(() => {
    const id = setInterval(() => {
      const total = Object.values(talk.current).reduce((a, b) => a + b, 0);
      const mine = talk.current[me] ?? 0;
      setNudge(count >= 3 && mine > NUDGE_AFTER_SECONDS && mine > total * NUDGE_SHARE);
    }, 5000);
    return () => clearInterval(id);
  }, [count, me]);

  const handQueue = Object.entries(hands)
    .sort((a, b) => a[1] - b[1])
    .map(([identity]) => identity);
  const myHandUp = me in hands;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.header}>
            <View style={styles.badges}>
              <Badge text="👨‍👩‍👧 English club" />
              {info.visibility === 'friends' && <Badge text="👥 Friends" />}
              {info.women_only && <Badge text="🚺 Women only" />}
              {info.locked && <Badge text="🔒 Locked" />}
            </View>
            <ThemedText type="subtitle">{info.name}</ThemedText>
            {info.description && <ThemedText themeColor="textSecondary">{info.description}</ThemedText>}
            <ThemedText type="small" themeColor="textSecondary">
              {count}/{GROUP_MAX} people
              {count < 3 ? ' · waiting for more people (best with 3–5)' : ''}
            </ThemedText>
          </View>

          <AudioUnlock />

          {isHost && (
            <View style={[styles.hostBar, { backgroundColor: theme.backgroundElement }]}>
              <ThemedText type="small" style={styles.flex}>
                ⭐ You&apos;re the host. Tap a person to mute or remove them.
              </ThemedText>
              <Button
                title={info.locked ? '🔓 Unlock' : '🔒 Lock'}
                variant="secondary"
                onPress={() =>
                  setGroupLocked(roomId, !info.locked)
                    .then(onChanged)
                    .catch(() => {})
                }
              />
            </View>
          )}

          {nudge && (
            <View style={[styles.nudge, { backgroundColor: theme.backgroundElement }]}>
              <ThemedText type="small">
                😊 Great speaking! Now ask someone a question so everyone gets a turn.
              </ThemedText>
            </View>
          )}

          {handQueue.length > 0 && (
            <ThemedText type="small" themeColor="textSecondary">
              ✋ Next to speak:{' '}
              {handQueue
                .map((id) => participants.find((p) => p.identity === id)?.name ?? '')
                .filter(Boolean)
                .join(' → ')}
            </ThemedText>
          )}

          <View style={styles.people}>
            {participants.map((p) => (
              <Person
                key={p.identity}
                participant={p}
                isMe={p.identity === me}
                isHost={p.identity === info.host_id}
                hostTools={isHost && p.identity !== me}
                handPosition={handQueue.indexOf(p.identity)}
                reaction={reactions[p.identity]}
                roomId={roomId}
                onTalk={(seconds) => {
                  talk.current[p.identity] = seconds;
                }}
                onReport={() => onReport(p.identity, p.name || 'this person')}
                onChanged={onChanged}
              />
            ))}
          </View>

          <TopicCard matchId={roomId} level={level} track={false} title="💡 NEED AN IDEA? TALK ABOUT" />
        </ScrollView>

        <View style={styles.reactions}>
          {REACTIONS.map((emoji, i) => (
            <Pressable
              key={emoji}
              accessibilityRole="button"
              accessibilityLabel={`React ${emoji}`}
              onPress={() => signal(SIGNAL.reactionBase + i)}
              style={[styles.reaction, { backgroundColor: theme.backgroundElement }]}>
              <ThemedText style={styles.reactionText}>{emoji}</ThemedText>
            </Pressable>
          ))}
        </View>
        <View style={styles.row}>
          <Button
            title={isMicrophoneEnabled ? 'Mute' : 'Unmute'}
            variant="secondary"
            onPress={() => localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled)}
            style={styles.flex}
          />
          <Button
            title={myHandUp ? '✋ Lower' : '✋ Raise hand'}
            variant="secondary"
            onPress={() => signal(myHandUp ? SIGNAL.handDown : SIGNAL.handUp)}
            style={styles.flex}
          />
          <Button title="Leave" variant="danger" onPress={onLeave} style={styles.flex} />
        </View>
      </SafeAreaView>
    </ThemedView>
  );
}

/** One person: name, speaking, talk time, hand, reaction; tap for mute-for-me / block / report / host tools. */
function Person({
  participant,
  isMe,
  isHost,
  hostTools,
  handPosition,
  reaction,
  roomId,
  onTalk,
  onReport,
  onChanged,
}: {
  participant: Participant;
  isMe: boolean;
  isHost: boolean;
  hostTools: boolean;
  handPosition: number;
  reaction: string | undefined;
  roomId: string;
  onTalk: (seconds: number) => void;
  onReport: () => void;
  onChanged: () => void;
}) {
  const theme = useTheme();
  const speaking = useIsSpeaking(participant);
  const [open, setOpen] = useState(false);
  const [mutedForMe, setMutedForMe] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [talked, setTalked] = useState(0);
  const name = participant.name || 'Member';

  // Count talk time while speaking.
  useEffect(() => {
    if (!speaking) return;
    const id = setInterval(() => setTalked((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [speaking]);
  useEffect(() => {
    onTalk(talked);
  }, [talked, onTalk]);

  function toggleMute() {
    if (!(participant instanceof RemoteParticipant)) return;
    participant.setVolume(mutedForMe ? 1 : 0);
    setMutedForMe(!mutedForMe);
  }

  async function act(action: () => Promise<unknown>, done: string) {
    try {
      await action();
      setNote(done);
      setOpen(false);
      onChanged();
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Something went wrong.');
    }
  }

  return (
    <View
      style={[
        styles.person,
        { backgroundColor: theme.backgroundElement, borderColor: speaking ? Brand.teal : 'transparent' },
      ]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={isMe ? 'You' : `Options for ${name}`}
        disabled={isMe}
        onPress={() => setOpen(!open)}
        style={styles.personTop}>
        <View style={[styles.avatar, { backgroundColor: isMe ? Brand.coral : Brand.teal }]}>
          <ThemedText style={styles.avatarText}>{reaction ?? name.slice(0, 1).toUpperCase()}</ThemedText>
        </View>
        <View style={styles.flex}>
          <ThemedText type="smallBold">
            {name}
            {isMe ? ' (you)' : ''}
            {isHost ? ' · ⭐ host' : ''}
            {handPosition >= 0 ? ` · ✋ ${handPosition + 1}` : ''}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {speaking ? '🔊 speaking' : mutedForMe ? '🔇 muted for you' : '🗣'} · {formatDuration(talked)}
          </ThemedText>
        </View>
        {!isMe && <ThemedText themeColor="textSecondary">⋯</ThemedText>}
      </Pressable>

      {open && (
        <View style={styles.menu}>
          <Button title={mutedForMe ? '🔈 Unmute for me' : '🔇 Mute for me'} variant="secondary" onPress={toggleMute} />
          {hostTools && (
            <Button
              title="🎙️ Turn off their mic"
              variant="secondary"
              onPress={() => act(() => muteGroupMember(roomId, participant.identity), `${name}'s mic was turned off.`)}
            />
          )}
          <Button
            title="🚫 Block"
            variant="secondary"
            onPress={() => act(() => blockGroupMember(roomId, participant.identity), `${name} is blocked. You won't meet again.`)}
          />
          <Button title="⚠️ Report" variant="secondary" onPress={onReport} />
          {hostTools && (
            <Button
              title={`Remove ${name} from the room`}
              variant="danger"
              onPress={() => act(() => removeGroupMember(roomId, participant.identity), `${name} was removed.`)}
            />
          )}
        </View>
      )}
      {note && (
        <ThemedText type="small" themeColor="textSecondary">
          {note}
        </ThemedText>
      )}
    </View>
  );
}

function Badge({ text }: { text: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.badge, { backgroundColor: theme.backgroundElement }]}>
      <ThemedText type="small">{text}</ThemedText>
    </View>
  );
}

/** Browsers may block sound until the user taps something. */
function AudioUnlock() {
  const { canPlayAudio, startAudio } = useAudioPlayback();
  if (canPlayAudio) return null;
  return <Button title="🔈 Tap to hear the room" onPress={() => startAudio()} />;
}

function Centered({ children }: { children: ReactNode }) {
  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={[styles.safeArea, styles.centered]}>{children}</SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  safeArea: { flex: 1, maxWidth: MaxContentWidth, padding: Spacing.four, gap: Spacing.three },
  centered: { alignItems: 'center', justifyContent: 'center', gap: Spacing.four },
  content: { gap: Spacing.three, paddingBottom: Spacing.four },
  header: { gap: Spacing.one },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
  badge: { paddingVertical: 2, paddingHorizontal: Spacing.two, borderRadius: Spacing.two },
  hostBar: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, padding: Spacing.two, borderRadius: Spacing.three },
  nudge: { padding: Spacing.three, borderRadius: Spacing.three },
  people: { gap: Spacing.two },
  person: { borderRadius: Spacing.three, padding: Spacing.three, gap: Spacing.two, borderWidth: 2 },
  personTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#ffffff', fontWeight: '700' },
  menu: { gap: Spacing.two },
  reactions: { flexDirection: 'row', justifyContent: 'center', gap: Spacing.two },
  reaction: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  reactionText: { fontSize: 22, lineHeight: 28 },
  row: { flexDirection: 'row', gap: Spacing.two },
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  summary: { alignItems: 'center', gap: Spacing.one },
});

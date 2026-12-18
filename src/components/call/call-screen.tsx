import {
  useAudioPlayback,
  useConnectionState,
  useIsSpeaking,
  useLocalParticipant,
  useRemoteParticipants,
} from '@livekit/components-react';
import { router, useLocalSearchParams } from 'expo-router';
import { ConnectionState, type Participant } from 'livekit-client';
import { useCallback, useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Spacing } from '@/constants/theme';
import { endMatch, getCallToken } from '@/lib/matching';

/** How long to wait for the partner to join before giving up. */
const NO_SHOW_MS = 30_000;

type EndReason = 'you-left' | 'partner-left' | 'no-show' | 'error';

const END_MESSAGES: Record<EndReason, string> = {
  'you-left': 'Call ended. Nice practice! 🎉',
  'partner-left': 'Your partner left the call.',
  'no-show': "Your partner didn't join. Let's find someone else.",
  error: 'Something went wrong with the call.',
};

export type RoomProps = {
  url: string;
  token: string;
  onEnd: (reason: EndReason) => void;
  onError: (message: string) => void;
  children: ReactNode;
};

type Props = {
  /** Platform setup before connecting (e.g. mic permission). Throw an Error to show its message. */
  prepare?: () => Promise<void>;
  /** Platform cleanup when the screen closes. */
  cleanup?: () => void;
  /** The platform's LiveKit room, wrapped around the call controls. */
  Room: ComponentType<RoomProps>;
};

export function CallScreen({ prepare, cleanup, Room }: Props) {
  const { matchId } = useLocalSearchParams<{ matchId: string }>();
  const [connection, setConnection] = useState<{ url: string; token: string } | null>(null);
  const [ended, setEnded] = useState<{ reason: EndReason; detail?: string } | null>(null);
  const endedRef = useRef(false);

  const finish = useCallback(
    (reason: EndReason, detail?: string) => {
      if (endedRef.current) return;
      endedRef.current = true;
      setEnded({ reason, detail });
      if (matchId) endMatch(matchId);
    },
    [matchId],
  );

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (!matchId) throw new Error('No call to join.');
        await prepare?.();
        const result = await getCallToken(matchId);
        if (active) setConnection(result);
      } catch (e) {
        if (active) finish('error', e instanceof Error ? e.message : undefined);
      }
    })();
    return () => {
      active = false;
      cleanup?.();
    };
    // Run once when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (ended) {
    return (
      <Centered>
        <ThemedText type="subtitle" style={styles.text}>
          {END_MESSAGES[ended.reason]}
        </ThemedText>
        {ended.detail && (
          <ThemedText themeColor="textSecondary" style={styles.text}>
            {ended.detail}
          </ThemedText>
        )}
        <View style={styles.stack}>
          <Button title="Find another partner" onPress={() => router.replace('/search')} />
          <Button title="Back to home" variant="link" onPress={() => router.back()} />
        </View>
      </Centered>
    );
  }

  if (!connection) {
    return (
      <Centered>
        <ActivityIndicator size="large" />
        <ThemedText style={styles.text}>Partner found! Connecting…</ThemedText>
      </Centered>
    );
  }

  return (
    <Room
      url={connection.url}
      token={connection.token}
      onEnd={finish}
      onError={(message) => finish('error', message)}>
      <CallControls onEnd={finish} />
    </Room>
  );
}

function CallControls({ onEnd }: { onEnd: (reason: EndReason) => void }) {
  const state = useConnectionState();
  const partners = useRemoteParticipants();
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();
  const partnerJoined = useRef(false);
  const partner = partners[0];

  // Partner joined, then left.
  useEffect(() => {
    if (partner) partnerJoined.current = true;
    else if (partnerJoined.current) onEnd('partner-left');
  }, [partner, onEnd]);

  // Partner never showed up.
  useEffect(() => {
    if (state !== ConnectionState.Connected) return;
    const timer = setTimeout(() => {
      if (!partnerJoined.current) onEnd('no-show');
    }, NO_SHOW_MS);
    return () => clearTimeout(timer);
  }, [state, onEnd]);

  const status =
    state !== ConnectionState.Connected
      ? 'Connecting…'
      : partner
        ? `Talking with ${partner.name || 'your partner'}`
        : 'Waiting for your partner to join…';

  return (
    <Centered>
      <ThemedText type="subtitle" style={styles.text}>
        {status}
      </ThemedText>
      {partner && (
        <ThemedText themeColor="textSecondary" style={styles.text}>
          Tip: introduce yourself and ask where they are from.
        </ThemedText>
      )}
      <AudioUnlock />
      <View style={styles.indicators}>
        {partner && <SpeakingIndicator participant={partner} label={`🔊 ${partner.name || 'Partner'} is speaking`} />}
        <SpeakingIndicator participant={localParticipant} label="🎙️ You are speaking" />
      </View>
      <View style={styles.row}>
        <Button
          title={isMicrophoneEnabled ? 'Mute' : 'Unmute'}
          variant="secondary"
          onPress={() => localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled)}
        />
        <Button title="End call" variant="danger" onPress={() => onEnd('you-left')} />
      </View>
    </Centered>
  );
}

/** Browsers may block sound until the user taps something; this button unblocks it. */
function AudioUnlock() {
  const { canPlayAudio, startAudio } = useAudioPlayback();
  if (canPlayAudio) return null;
  return <Button title="🔈 Tap to hear your partner" onPress={() => startAudio()} />;
}

/** Shows a label only while this participant's voice is detected. */
function SpeakingIndicator({ participant, label }: { participant: Participant; label: string }) {
  const speaking = useIsSpeaking(participant);
  return (
    <ThemedText type="small" themeColor="textSecondary" style={[styles.text, !speaking && styles.hidden]}>
      {label}
    </ThemedText>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>{children}</SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.four,
    paddingHorizontal: Spacing.four,
  },
  text: { textAlign: 'center' },
  row: { flexDirection: 'row', gap: Spacing.three },
  indicators: { gap: Spacing.one, minHeight: 48 },
  hidden: { opacity: 0 },
  stack: { alignSelf: 'stretch', gap: Spacing.two },
});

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
import type { Level } from '@/constants/levels';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { endMatch, getCallToken } from '@/lib/matching';
import { blockUser } from '@/lib/safety';

import { ReportForm } from './report-form';
import { TopicCard } from './topic-card';

/** How long to wait for the partner to join before giving up. */
const NO_SHOW_MS = 30_000;

type EndReason = 'you-left' | 'partner-left' | 'no-show' | 'error' | 'reported';

const END_MESSAGES: Record<EndReason, string> = {
  'you-left': 'Call ended. Nice practice! 🎉',
  'partner-left': 'Your partner left the call.',
  'no-show': "Your partner didn't join. Let's find someone else.",
  error: 'Something went wrong with the call.',
  reported: 'Call ended.',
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
  const { profile } = useAuth();
  const [connection, setConnection] = useState<{ url: string; token: string } | null>(null);
  const [ended, setEnded] = useState<{ reason: EndReason; detail?: string } | null>(null);
  const endedRef = useRef(false);
  const [partnerName, setPartnerName] = useState<string | null>(null);
  const [safety, setSafety] = useState<'none' | 'reporting' | 'reported' | 'blocking' | 'blocked'>('none');
  const [safetyError, setSafetyError] = useState<string | null>(null);

  const finish = useCallback(
    (reason: EndReason, detail?: string) => {
      if (endedRef.current) return;
      endedRef.current = true;
      setEnded({ reason, detail });
      if (reason === 'reported') setSafety('reporting');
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

  async function block() {
    if (!matchId) return;
    setSafety('blocking');
    setSafetyError(null);
    try {
      await blockUser(matchId);
      setSafety('blocked');
    } catch (e) {
      setSafety('none');
      setSafetyError(e instanceof Error ? e.message : 'Could not block.');
    }
  }

  if (ended && safety === 'reporting' && matchId) {
    return (
      <ThemedView style={styles.container}>
        <SafeAreaView style={styles.container}>
          <ReportForm
            matchId={matchId}
            partnerName={partnerName ?? 'your partner'}
            onDone={() => setSafety('reported')}
            onCancel={() => setSafety('none')}
          />
        </SafeAreaView>
      </ThemedView>
    );
  }

  if (ended) {
    const name = partnerName ?? 'your partner';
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
        {safety === 'reported' && (
          <ThemedText themeColor="textSecondary" style={styles.text}>
            Thank you for reporting. {name} is blocked and our team will review it.
          </ThemedText>
        )}
        {safety === 'blocked' && (
          <ThemedText themeColor="textSecondary" style={styles.text}>
            {name} is blocked. You won&apos;t be matched again.
          </ThemedText>
        )}
        {safetyError && <ThemedText style={styles.error}>{safetyError}</ThemedText>}
        <View style={styles.stack}>
          <Button title="Find another partner" onPress={() => router.replace('/search')} />
          {partnerName && matchId && (safety === 'none' || safety === 'blocking') && (
            <View style={styles.row}>
              <Button
                title={`Block ${partnerName}`}
                variant="secondary"
                loading={safety === 'blocking'}
                onPress={block}
                style={styles.flex}
              />
              <Button
                title="Report"
                variant="secondary"
                disabled={safety === 'blocking'}
                onPress={() => setSafety('reporting')}
                style={styles.flex}
              />
            </View>
          )}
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
      <CallControls
        matchId={matchId}
        level={profile?.level ?? 'beginner'}
        onEnd={finish}
        onPartner={setPartnerName}
      />
    </Room>
  );
}

function CallControls({
  matchId,
  level,
  onEnd,
  onPartner,
}: {
  matchId: string;
  level: Level;
  onEnd: (reason: EndReason) => void;
  onPartner: (name: string) => void;
}) {
  const state = useConnectionState();
  const partners = useRemoteParticipants();
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();
  const partnerJoined = useRef(false);
  const partner = partners[0];

  // Partner joined, then left.
  useEffect(() => {
    if (partner) {
      partnerJoined.current = true;
      onPartner(partner.name || 'your partner');
    }
    else if (partnerJoined.current) onEnd('partner-left');
  }, [partner, onEnd, onPartner]);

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
      {partner && <TopicCard matchId={matchId} level={level} />}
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
      {partner && <Button title="Report a problem" variant="link" onPress={() => onEnd('reported')} />}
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
  flex: { flex: 1 },
  error: { color: '#D93636', textAlign: 'center' },
});

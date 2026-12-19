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
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FeedbackReport } from '@/components/practice/feedback-report';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import type { Level } from '@/constants/levels';
import { Spacing } from '@/constants/theme';
import type { Feedback } from '@/lib/ai';
import { useAuth } from '@/lib/auth';
import { onCallEnded, sendFriendRequest } from '@/lib/friends';
import { endMatch, getCallToken } from '@/lib/matching';
import { formatDuration, ratePartner, startMatch, STREAK_MINUTES, xpForCall } from '@/lib/progress';
import { blockUser } from '@/lib/safety';
import { maybeAskForReview } from '@/lib/store-review';

import { CallFeedbackButton, CallFeedbackToggle } from './call-feedback';
import { PartnerCard } from './partner-card';
import { PhrasesToTry } from './phrases-to-try';
import { ReportForm } from './report-form';
import { TopicCard } from './topic-card';

/** How long to wait for the partner to join before giving up. */
const NO_SHOW_MS = 30_000;

type EndReason = 'you-left' | 'partner-left' | 'no-show' | 'error' | 'reported' | 'declined' | 'missed';

/** Random call, or a friend call you made ("caller") or answered ("callee"). */
type Direct = 'caller' | 'callee' | undefined;

function endMessage(reason: EndReason, name: string): string {
  switch (reason) {
    case 'you-left':
      return 'Call ended. Nice practice! 🎉';
    case 'partner-left':
      return `${name} left the call.`;
    case 'no-show':
      return "Your partner didn't join. Let's find someone else.";
    case 'declined':
      return `${name} can't talk right now. Try again later or send a message.`;
    case 'missed':
      return 'The call has ended.';
    case 'error':
      return 'Something went wrong with the call.';
    case 'reported':
      return 'Call ended.';
  }
}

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
  const params = useLocalSearchParams<{ matchId: string; direct?: string; name?: string }>();
  const matchId = params.matchId;
  const direct: Direct = params.direct === 'caller' || params.direct === 'callee' ? params.direct : undefined;
  const { profile } = useAuth();
  const [connection, setConnection] = useState<{ url: string; token: string } | null>(null);
  const [ended, setEnded] = useState<{ reason: EndReason; detail?: string; talkSeconds: number } | null>(null);
  const endedRef = useRef(false);
  const [partnerName, setPartnerName] = useState<string | null>(params.name || null);
  const [partnerId, setPartnerId] = useState<string | null>(null);
  const [safety, setSafety] = useState<'none' | 'reporting' | 'reported' | 'blocking' | 'blocked'>('none');
  const [safetyError, setSafetyError] = useState<string | null>(null);
  // When both people were connected (talk time starts). Ref for finish(), state for the timer.
  const startedAtRef = useRef<number | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  // AI feedback on this call: turned on during the call; the report is shown after it.
  const [feedbackOn, setFeedbackOn] = useState(false);
  const [report, setReport] = useState<Feedback | null>(null);

  const markStarted = useCallback(() => {
    if (startedAtRef.current || !matchId) return;
    const now = Date.now();
    startedAtRef.current = now;
    setStartedAt(now);
    startMatch(matchId);
  }, [matchId]);

  const finish = useCallback(
    (reason: EndReason, detail?: string) => {
      if (endedRef.current) return;
      endedRef.current = true;
      // A friend who never picked up didn't "leave": say it in friend-call words.
      if (direct && reason === 'no-show') reason = direct === 'caller' ? 'declined' : 'missed';
      const talkSeconds = startedAtRef.current ? (Date.now() - startedAtRef.current) / 1000 : 0;
      setEnded({ reason, detail, talkSeconds });
      if (reason === 'reported') setSafety('reporting');
      if (matchId) endMatch(matchId);
    },
    [matchId, direct],
  );

  const onPartner = useCallback((name: string, identity: string) => {
    setPartnerName(name);
    setPartnerId(identity);
  }, []);

  // Friend calls: the other person declined (or the caller hung up) before anyone talked.
  useEffect(() => {
    if (!direct || !matchId) return;
    return onCallEnded(matchId, () => {
      if (!startedAtRef.current) finish(direct === 'caller' ? 'declined' : 'missed');
    });
  }, [direct, matchId, finish]);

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

  if (ended && report) {
    return (
      <ThemedView style={styles.container}>
        <SafeAreaView style={styles.reportArea}>
          <ScrollView contentContainerStyle={styles.reportContent}>
            <ThemedText type="subtitle" style={styles.text}>
              Your call feedback
            </ThemedText>
            <FeedbackReport feedback={report} />
          </ScrollView>
          <Button title="Done" onPress={() => setReport(null)} />
        </SafeAreaView>
      </ThemedView>
    );
  }

  if (ended) {
    const name = partnerName ?? 'your partner';
    return (
      <Centered>
        <ThemedText type="subtitle" style={styles.text}>
          {endMessage(ended.reason, name)}
        </ThemedText>
        {ended.detail && (
          <ThemedText themeColor="textSecondary" style={styles.text}>
            {ended.detail}
          </ThemedText>
        )}
        {ended.talkSeconds >= 60 && <CallSummary seconds={ended.talkSeconds} />}
        {feedbackOn && matchId && (
          <CallFeedbackButton
            matchId={matchId}
            onReport={(feedback) => {
              setReport(feedback);
              setFeedbackOn(false); // one report per call
            }}
          />
        )}
        {!direct && partnerName && matchId && startedAt && safety === 'none' && (
          <RatePartner matchId={matchId} name={partnerName} talkSeconds={ended.talkSeconds} />
        )}
        {!direct && partnerName && partnerId && matchId && ended.talkSeconds >= 60 && safety === 'none' && (
          <AddFriend matchId={matchId} partnerId={partnerId} name={partnerName} />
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
          {!direct && <Button title="Find another partner" onPress={() => router.replace('/search')} />}
          {startedAt && partnerName && matchId && (safety === 'none' || safety === 'blocking') && (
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
          <Button title={direct ? 'Back' : 'Back to home'} variant={direct ? 'primary' : 'link'} onPress={() => router.back()} />
        </View>
      </Centered>
    );
  }

  if (!connection) {
    return (
      <Centered>
        <ActivityIndicator size="large" />
        <ThemedText style={styles.text}>
          {direct === 'caller' ? `Calling ${partnerName ?? 'your friend'}…` : direct ? 'Connecting…' : 'Partner found! Connecting…'}
        </ThemedText>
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
        startedAt={startedAt}
        onEnd={finish}
        onPartner={onPartner}
        direct={direct}
        friendName={partnerName}
        onStarted={markStarted}
        feedbackOn={feedbackOn}
        onFeedbackOn={() => setFeedbackOn(true)}
      />
    </Room>
  );
}

function CallControls({
  matchId,
  level,
  startedAt,
  onEnd,
  onPartner,
  onStarted,
  feedbackOn,
  onFeedbackOn,
  direct,
  friendName,
}: {
  matchId: string;
  level: Level;
  startedAt: number | null;
  onEnd: (reason: EndReason) => void;
  onPartner: (name: string, identity: string) => void;
  onStarted: () => void;
  feedbackOn: boolean;
  onFeedbackOn: () => void;
  direct: Direct;
  friendName: string | null;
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
      onPartner(partner.name || 'your partner', partner.identity);
      onStarted();
    }
    else if (partnerJoined.current) onEnd('partner-left');
  }, [partner, onEnd, onPartner, onStarted]);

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
        : direct === 'caller'
          ? `📞 Ringing ${friendName ?? 'your friend'}…`
          : 'Waiting for your partner to join…';

  return (
    <Centered>
      <ThemedText type="subtitle" style={styles.text}>
        {status}
      </ThemedText>
      {partner && startedAt && <CallTimer startedAt={startedAt} />}
      {partner && <PartnerCard matchId={matchId} />}
      {partner && <TopicCard matchId={matchId} level={level} />}
      {partner && <PhrasesToTry />}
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
      {partner && (
        <CallFeedbackToggle
          matchId={matchId}
          partnerName={partner.name || 'your partner'}
          on={feedbackOn}
          onEnabled={onFeedbackOn}
        />
      )}
      {partner && <Button title="Report a problem" variant="link" onPress={() => onEnd('reported')} />}
    </Centered>
  );
}

/** Elapsed talk time, updated every second. */
function CallTimer({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <ThemedText themeColor="textSecondary" style={styles.timer}>
      ⏱ {formatDuration((now - startedAt) / 1000)}
    </ThemedText>
  );
}

/** "You talked for 06:12 · +11 XP" after a call. */
function CallSummary({ seconds }: { seconds: number }) {
  const xp = xpForCall(seconds);
  return (
    <View style={styles.summary}>
      <ThemedText style={styles.text}>
        You talked for <ThemedText style={styles.bold}>{formatDuration(seconds)}</ThemedText>
      </ThemedText>
      {xp > 0 && (
        <ThemedText type="subtitle" themeColor="accent" style={styles.text}>
          +{xp} XP
        </ThemedText>
      )}
      {seconds < STREAK_MINUTES * 60 && (
        <ThemedText type="small" themeColor="textSecondary" style={styles.text}>
          Talk for {STREAK_MINUTES}+ minutes to count towards your streak.
        </ThemedText>
      )}
    </View>
  );
}

/** Thumbs up / down for the partner. Low-rated users are matched last. */
function RatePartner({ matchId, name, talkSeconds }: { matchId: string; name: string; talkSeconds: number }) {
  const [choice, setChoice] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function rate(positive: boolean) {
    setChoice(positive);
    setError(null);
    try {
      await ratePartner(matchId, positive);
      // A good call is the right moment to ask for a store rating (rarely; the store decides).
      if (positive) setTimeout(() => maybeAskForReview(talkSeconds), 1500);
    } catch (e) {
      setChoice(null);
      setError(e instanceof Error ? e.message : 'Could not save your rating.');
    }
  }

  if (choice === true) {
    return <ThemedText themeColor="textSecondary" style={styles.text}>Thanks! Glad you enjoyed it. 😊</ThemedText>;
  }
  if (choice === false) {
    return (
      <ThemedText themeColor="textSecondary" style={styles.text}>
        Sorry about that. If {name} broke the rules, please block or report them below.
      </ThemedText>
    );
  }
  return (
    <View style={styles.rating}>
      <ThemedText style={styles.text}>How was your call with {name}?</ThemedText>
      <View style={styles.row}>
        <Button title="👍 Good" variant="secondary" onPress={() => rate(true)} style={styles.flex} />
        <Button title="👎 Not good" variant="secondary" onPress={() => rate(false)} style={styles.flex} />
      </View>
      {error && <ThemedText style={styles.error}>{error}</ThemedText>}
    </View>
  );
}

/** After a good random call: send a friend request. Both people must agree before they can message or call. */
function AddFriend({ matchId, partnerId, name }: { matchId: string; partnerId: string; name: string }) {
  const [state, setState] = useState<'idle' | 'sending' | 'pending' | 'friends'>('idle');
  const [error, setError] = useState<string | null>(null);

  async function add() {
    setState('sending');
    setError(null);
    try {
      const result = await sendFriendRequest(matchId, partnerId);
      setState(result === 'pending' ? 'pending' : 'friends');
    } catch (e) {
      setState('idle');
      setError(e instanceof Error ? e.message : 'Could not send the request.');
    }
  }

  if (state === 'pending') {
    return (
      <ThemedText themeColor="textSecondary" style={styles.text}>
        Friend request sent. If {name} accepts, you can message and call each other.
      </ThemedText>
    );
  }
  if (state === 'friends') {
    return (
      <ThemedText themeColor="textSecondary" style={styles.text}>
        🎉 You and {name} are now friends. Find them in the Friends tab.
      </ThemedText>
    );
  }
  return (
    <View style={styles.rating}>
      <Button title={`👥 Add ${name} as a friend`} variant="secondary" loading={state === 'sending'} onPress={add} />
      {error && <ThemedText style={styles.error}>{error}</ThemedText>}
    </View>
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
  timer: { fontVariant: ['tabular-nums'], fontSize: 18 },
  summary: { alignItems: 'center', gap: Spacing.one },
  rating: { alignSelf: 'stretch', gap: Spacing.two },
  bold: { fontWeight: '700' },
  error: { color: '#D93636', textAlign: 'center' },
  reportArea: { flex: 1, padding: Spacing.four, gap: Spacing.three },
  reportContent: { gap: Spacing.four, paddingBottom: Spacing.four },
});

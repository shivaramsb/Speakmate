import { useDataChannel, useLocalParticipant } from '@livekit/components-react';
import { Track } from 'livekit-client';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Brand, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { AiError, type Feedback } from '@/lib/ai';
import { discardCallFeedback, finishCallFeedback, startCallFeedback } from '@/lib/call-feedback';

/**
 * During a call: lets the user turn on AI feedback for THEIR OWN voice.
 * Explains what happens first, and tells the partner (over the data channel) when it is on.
 */
export function CallFeedbackToggle({
  matchId,
  partnerName,
  on,
  onEnabled,
}: {
  matchId: string;
  partnerName: string;
  on: boolean;
  onEnabled: () => void;
}) {
  const theme = useTheme();
  const { localParticipant } = useLocalParticipant();
  const [step, setStep] = useState<'idle' | 'confirm' | 'starting'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [partnerOn, setPartnerOn] = useState(false);

  const { send } = useDataChannel('feedback', () => setPartnerOn(true));

  async function turnOn() {
    const trackSid = localParticipant.getTrackPublication(Track.Source.Microphone)?.trackSid;
    if (!trackSid) {
      setError('Turn on your microphone first.');
      setStep('idle');
      return;
    }
    setStep('starting');
    setError(null);
    try {
      await startCallFeedback(matchId, trackSid);
      onEnabled();
      send(Uint8Array.of(1), { reliable: true }).catch(() => {});
    } catch (e) {
      setError(
        e instanceof AiError && e.canUpgrade
          ? `${e.message} (Profile → Premium)`
          : e instanceof Error
            ? e.message
            : 'Could not turn on AI feedback.',
      );
    }
    setStep('idle');
  }

  return (
    <View style={styles.wrapper}>
      {partnerOn && (
        <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
          ℹ️ {partnerName} turned on AI feedback for their own voice. You are not recorded.
        </ThemedText>
      )}

      {on ? (
        <ThemedText type="small" style={[styles.center, { color: Brand.danger }]}>
          🔴 AI feedback is on · only your voice is recorded
        </ThemedText>
      ) : step === 'confirm' ? (
        <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
          <ThemedText type="smallBold">📝 AI feedback on this call</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            From now until the call ends, only YOUR voice is recorded. After the call it is turned into text and
            checked by AI, then the audio is deleted. {partnerName} is not recorded and will see that you turned this
            on.
          </ThemedText>
          <View style={styles.row}>
            <Button title="Turn on" onPress={turnOn} style={styles.flex} />
            <Button title="Cancel" variant="link" onPress={() => setStep('idle')} />
          </View>
        </View>
      ) : (
        <Button
          title="📝 Get AI feedback on this call"
          variant="link"
          loading={step === 'starting'}
          onPress={() => setStep('confirm')}
        />
      )}

      {error && (
        <ThemedText type="small" style={[styles.center, { color: Brand.danger }]}>
          {error}
        </ThemedText>
      )}
    </View>
  );
}

/**
 * After the call: "See my AI feedback". If the user leaves without asking, the recording is deleted.
 */
export function CallFeedbackButton({ matchId, onReport }: { matchId: string; onReport: (f: Feedback) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const handled = useRef(false);

  useEffect(
    () => () => {
      if (!handled.current) discardCallFeedback(matchId);
    },
    [matchId],
  );

  async function getFeedback() {
    setBusy(true);
    setError(null);
    handled.current = true; // the server deletes the audio whatever the result
    try {
      onReport(await finishCallFeedback(matchId));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not make your feedback.');
    }
    setBusy(false);
  }

  if (error) {
    return (
      <ThemedText themeColor="textSecondary" style={styles.center}>
        {error}
      </ThemedText>
    );
  }
  return (
    <View style={styles.wrapper}>
      <Button title="📝 See my AI feedback" onPress={getFeedback} loading={busy} />
      {busy && (
        <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
          Listening back to your English… this can take up to a minute.
        </ThemedText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { alignSelf: 'stretch', gap: Spacing.two },
  card: { borderRadius: Spacing.four, padding: Spacing.three, gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  flex: { flex: 1 },
  center: { textAlign: 'center' },
});

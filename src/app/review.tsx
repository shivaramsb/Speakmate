import * as Speech from 'expo-speech';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Brand, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { getDuePhrases, reviewPhrase, type SavedPhrase } from '@/lib/phrases';
import { scheduleReviewReminders } from '@/lib/review-reminder';
import { cleanForSpeech, pickVoice, SPEECH_RATE } from '@/lib/voice';

/** Quick daily review: up to 10 cards. Think of the answer, reveal it, say if you knew it. */
export default function ReviewScreen() {
  const theme = useTheme();
  const { profile } = useAuth();
  const [cards, setCards] = useState<SavedPhrase[] | null>(null);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [knewCount, setKnewCount] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getDuePhrases()
      .then(setCards)
      .catch(() => setError('Could not load your review.'));
    return () => {
      Speech.stop();
      scheduleReviewReminders(); // the next reminders reflect what's due after this review
    };
  }, []);

  async function speak(text: string) {
    Speech.stop();
    const voice = await pickVoice();
    Speech.speak(cleanForSpeech(text), {
      language: 'en-US',
      voice,
      rate: SPEECH_RATE[profile?.level ?? 'intermediate'],
    });
  }

  function answer(knew: boolean) {
    const card = cards?.[index];
    if (!card) return;
    reviewPhrase(card.id, knew).catch(() => setError('Could not save your answer.'));
    if (knew) setKnewCount((n) => n + 1);
    Speech.stop();
    setRevealed(false);
    setIndex((i) => i + 1);
  }

  if (!cards) {
    return (
      <Shell>
        {error ? <ThemedText style={styles.error}>{error}</ThemedText> : <ActivityIndicator />}
      </Shell>
    );
  }

  const card = cards[index];
  if (!card) {
    return (
      <Shell>
        <ThemedText type="title" style={styles.center}>
          {cards.length === 0 ? '✓' : '🎉'}
        </ThemedText>
        <ThemedText type="subtitle" style={styles.center}>
          {cards.length === 0 ? 'Nothing to review right now' : 'Review done!'}
        </ThemedText>
        {cards.length > 0 && (
          <ThemedText themeColor="textSecondary" style={styles.center}>
            You knew {knewCount} of {cards.length}. The ones you missed come back tomorrow. Try using one of them in
            your next call!
          </ThemedText>
        )}
        <Button title="Done" onPress={() => router.back()} />
      </Shell>
    );
  }

  const isCorrection = card.kind === 'correction';

  return (
    <Shell>
      <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
        {index + 1} / {cards.length}
      </ThemedText>

      <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
        <ThemedText type="smallBold" themeColor="textSecondary" style={styles.center}>
          {isCorrection ? 'HOW DO YOU SAY THIS BETTER?' : 'WHICH PHRASE MEANS THIS?'}
        </ThemedText>
        <ThemedText type="subtitle" style={[styles.center, isCorrection && styles.original]}>
          {isCorrection ? card.original : (card.note ?? card.phrase)}
        </ThemedText>

        {revealed ? (
          <>
            <View style={[styles.divider, { backgroundColor: theme.backgroundSelected }]} />
            <ThemedText type="subtitle" style={[styles.center, { color: theme.tint }]}>
              {card.phrase}
            </ThemedText>
            {isCorrection && card.note && (
              <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
                {card.note}
              </ThemedText>
            )}
            <Button title="🔊 Listen" variant="link" onPress={() => speak(card.phrase)} />
          </>
        ) : (
          <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
            Say your answer out loud, then tap Show answer.
          </ThemedText>
        )}
      </View>

      <SayIt
        key={card.id}
        target={card.phrase}
        onHeard={() => setRevealed(true)}
        beforeListening={() => Speech.stop()}
      />

      {revealed ? (
        <View style={styles.row}>
          <Button title="😕 Still learning" variant="secondary" onPress={() => answer(false)} style={styles.flex} />
          <Button title="✅ I knew it" onPress={() => answer(true)} style={styles.flex} />
        </View>
      ) : (
        <Button
          title="Show answer"
          onPress={() => {
            setRevealed(true);
            speak(card.phrase);
          }}
        />
      )}
      {error && <ThemedText style={styles.error}>{error}</ThemedText>}
      <Button title="Stop for now" variant="link" onPress={() => router.back()} />
    </Shell>
  );
}

/** Lowercase words without punctuation, so "I'm fine." and "im fine" compare well. */
function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/** 0-1: how close the spoken words are to the target (word-level edit distance). */
function similarity(said: string, target: string): number {
  const a = words(said);
  const b = words(target);
  if (b.length === 0) return 0;
  const dist: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dist[0];
    dist[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dist[j];
      dist[j] = Math.min(dist[j] + 1, dist[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = temp;
    }
  }
  return Math.max(0, 1 - dist[b.length] / Math.max(a.length, b.length));
}

/** "🎤 Say it": listens once, then says how close you were. */
function SayIt({ target, onHeard, beforeListening }: { target: string; onHeard: () => void; beforeListening: () => void }) {
  const [state, setState] = useState<'idle' | 'listening' | 'done' | 'unavailable'>('idle');
  const [heard, setHeard] = useState('');
  const [said, setSaid] = useState('');
  const finalText = useRef('');
  const mine = useRef(false); // events belong to this card's listening

  async function listen() {
    beforeListening();
    try {
      const available = ExpoSpeechRecognitionModule.isRecognitionAvailable();
      const permission = available ? await ExpoSpeechRecognitionModule.requestPermissionsAsync() : null;
      if (!permission?.granted) {
        setState('unavailable');
        return;
      }
      finalText.current = '';
      setHeard('');
      setSaid('');
      mine.current = true;
      setState('listening');
      ExpoSpeechRecognitionModule.start({ lang: 'en-US', interimResults: true, continuous: false });
    } catch {
      setState('unavailable');
    }
  }

  useSpeechRecognitionEvent('result', (event) => {
    if (!mine.current) return;
    const text = event.results[0]?.transcript ?? '';
    if (event.isFinal) finalText.current = `${finalText.current} ${text}`.trim();
    setHeard(event.isFinal ? finalText.current : `${finalText.current} ${text}`.trim());
  });

  useSpeechRecognitionEvent('end', () => {
    if (!mine.current) return;
    mine.current = false;
    setSaid(finalText.current);
    setState('done');
    if (finalText.current) onHeard();
  });

  useSpeechRecognitionEvent('error', (event) => {
    if (!mine.current) return;
    if (event.error === 'not-allowed') setState('unavailable');
  });

  useEffect(
    () => () => {
      if (mine.current) ExpoSpeechRecognitionModule.abort();
    },
    [],
  );

  if (state === 'unavailable') {
    return (
      <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
        Voice check isn&apos;t available here (microphone off). Say it out loud anyway!
      </ThemedText>
    );
  }

  const score = said ? similarity(said, target) : 0;

  return (
    <View style={styles.sayIt}>
      {state === 'listening' && (
        <ThemedText themeColor="textSecondary" style={styles.center}>
          🎙️ Listening… {heard && `“${heard}”`}
        </ThemedText>
      )}
      {state === 'done' &&
        (said ? (
          <ThemedText style={[styles.center, { color: score >= 0.75 ? Brand.teal : score >= 0.4 ? Brand.coral : Brand.danger }]}>
            {score >= 0.75
              ? `✅ Great, you said it right! “${said}”`
              : score >= 0.4
                ? `Almost! You said: “${said}”`
                : `You said: “${said}”. Listen and try again.`}
          </ThemedText>
        ) : (
          <ThemedText themeColor="textSecondary" style={styles.center}>
            I didn&apos;t hear anything. Tap and try again.
          </ThemedText>
        ))}
      <Button
        title={state === 'listening' ? '⏹ Stop' : state === 'done' ? '🎤 Try again' : '🎤 Say it'}
        variant="secondary"
        onPress={() => (state === 'listening' ? ExpoSpeechRecognitionModule.stop() : listen())}
      />
    </View>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>{children}</SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  safeArea: { flex: 1, maxWidth: MaxContentWidth, padding: Spacing.four, justifyContent: 'center', gap: Spacing.four },
  card: { borderRadius: Spacing.four, padding: Spacing.four, gap: Spacing.three },
  divider: { height: 1, alignSelf: 'stretch' },
  center: { textAlign: 'center' },
  original: { color: Brand.danger },
  row: { flexDirection: 'row', gap: Spacing.three },
  flex: { flex: 1 },
  error: { color: Brand.danger, textAlign: 'center' },
  sayIt: { gap: Spacing.two },
});

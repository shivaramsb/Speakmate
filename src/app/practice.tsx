import * as Speech from 'expo-speech';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FeedbackReport } from '@/components/practice/feedback-report';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Brand, MaxContentWidth, Spacing } from '@/constants/theme';
import { TOPICS } from '@/constants/topics';
import { useTheme } from '@/hooks/use-theme';
import { AiError, aiFeedback, aiReply, type Feedback, type Line } from '@/lib/ai';
import { useAuth } from '@/lib/auth';
import { CAN_LISTEN_CONTINUOUSLY, cleanForSpeech, pickVoice, SPEECH_RATE } from '@/lib/voice';

type Status = 'thinking' | 'speaking' | 'listening' | 'idle';

/** With continuous listening: how long a pause means "I'm done" (longer if a word was cut off mid-way). */
const PAUSE_AFTER_FINAL_MS = 1800;
const PAUSE_AFTER_PARTIAL_MS = 3000;
/** Stop listening if the learner says nothing at all. */
const NO_SPEECH_MS = 9000;

export default function PracticeScreen() {
  const { profile } = useAuth();
  const theme = useTheme();
  const level = profile?.level ?? 'intermediate';
  const [topic] = useState(() => {
    const list = TOPICS[level];
    return list[Math.floor(Math.random() * list.length)];
  });

  const [lines, setLines] = useState<Line[]>([]);
  const [status, setStatus] = useState<Status>('thinking');
  const [heard, setHeard] = useState(''); // what speech recognition has caught so far
  const [typing, setTypingState] = useState(false); // typing instead of speaking
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [limitReached, setLimitReached] = useState(false);
  const [canUpgrade, setCanUpgrade] = useState(false); // Premium would give more AI practice

  const [ending, setEnding] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const linesRef = useRef<Line[]>([]);
  const finalText = useRef('');
  const active = useRef(true);
  const scroll = useRef<ScrollViewInstance>(null);
  const typingRef = useRef(false);
  const pauseTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  function waitForPause(ms: number) {
    clearTimeout(pauseTimer.current);
    pauseTimer.current = setTimeout(() => ExpoSpeechRecognitionModule.stop(), ms);
  }

  function setTyping(value: boolean) {
    typingRef.current = value;
    setTypingState(value);
  }

  function addLine(line: Line) {
    linesRef.current = [...linesRef.current, line];
    setLines(linesRef.current);
  }

  /** Reads a line aloud. `replay` = the learner tapped a line to hear it again, slower. */
  async function say(text: string, replay = false) {
    if (replay) {
      if (status === 'listening' || status === 'thinking') return;
      await Speech.stop();
    }
    setStatus('speaking');
    const voice = await pickVoice();
    if (!active.current) return;
    Speech.speak(cleanForSpeech(text), {
      language: 'en-US',
      voice,
      rate: SPEECH_RATE[level] * (replay ? 0.8 : 1),
      onDone: () => {
        if (!active.current) return;
        // Hands-free: listen as soon as the partner stops talking.
        if (replay || typingRef.current) setStatus('idle');
        else listen();
      },
      onStopped: () => {
        if (active.current) setStatus((s) => (s === 'speaking' ? 'idle' : s));
      },
      onError: () => {
        if (active.current) setStatus('idle');
      },
    });
  }

  /** Gets the partner's next line. Callers set the "thinking" status first. */
  async function ask() {
    try {
      const reply = await aiReply(topic, linesRef.current);
      if (!active.current) return;
      addLine({ role: 'partner', text: reply });
      say(reply);
    } catch (e) {
      if (!active.current) return;
      setError(e instanceof Error ? e.message : 'Something went wrong.');
      if (e instanceof AiError && e.dailyLimit) {
        setLimitReached(true);
        setCanUpgrade(e.canUpgrade);
      }
      setStatus('idle');
    }
  }

  function sendLearner(text: string) {
    const clean = text.trim();
    if (!clean) return;
    addLine({ role: 'learner', text: clean });
    setStatus('thinking');
    setError(null);
    ask();
  }

  async function listen() {
    Speech.stop();
    setError(null);
    try {
      const available = ExpoSpeechRecognitionModule.isRecognitionAvailable();
      const permission = available ? await ExpoSpeechRecognitionModule.requestPermissionsAsync() : null;
      if (!permission?.granted) {
        setTyping(true);
        setError(available ? 'Microphone permission is off, so you can type instead.' : 'Voice input is not available here, so you can type instead.');
        setStatus('idle');
        return;
      }
      finalText.current = '';
      setHeard('');
      setStatus('listening');
      ExpoSpeechRecognitionModule.start({
        lang: 'en-US',
        interimResults: true,
        continuous: CAN_LISTEN_CONTINUOUSLY,
        androidIntentOptions: {
          // Learners pause to think: wait a bit longer before deciding they have finished.
          EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: 2500,
          EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: 2500,
        },
      });
      if (CAN_LISTEN_CONTINUOUSLY) waitForPause(NO_SPEECH_MS);
    } catch {
      setTyping(true);
      setStatus('idle');
    }
  }

  useSpeechRecognitionEvent('result', (event) => {
    const text = event.results[0]?.transcript ?? '';
    if (event.isFinal) finalText.current = `${finalText.current} ${text}`.trim();
    setHeard(event.isFinal ? finalText.current : `${finalText.current} ${text}`.trim());
    if (CAN_LISTEN_CONTINUOUSLY) waitForPause(event.isFinal ? PAUSE_AFTER_FINAL_MS : PAUSE_AFTER_PARTIAL_MS);
  });

  useSpeechRecognitionEvent('error', (event) => {
    if (event.error === 'not-allowed') {
      setTyping(true);
      setError('Microphone permission is off, so you can type instead.');
    } else if (event.error !== 'no-speech' && event.error !== 'aborted' && event.error !== 'speech-timeout') {
      setError("Sorry, I couldn't hear that. Tap the mic and try again.");
    }
  });

  useSpeechRecognitionEvent('end', () => {
    clearTimeout(pauseTimer.current);
    if (!active.current) return;
    const text = finalText.current;
    finalText.current = '';
    setHeard('');
    if (text) sendLearner(text);
    else setStatus((s) => (s === 'listening' ? 'idle' : s));
  });

  // Start: the partner says hello. Stop all audio when leaving.
  useEffect(() => {
    active.current = true;
    ask();
    return () => {
      active.current = false;
      clearTimeout(pauseTimer.current);
      Speech.stop();
      ExpoSpeechRecognitionModule.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function end() {
    active.current = false;
    clearTimeout(pauseTimer.current);
    Speech.stop();
    ExpoSpeechRecognitionModule.abort();
    const learnerLines = linesRef.current.filter((l) => l.role === 'learner').length;
    if (learnerLines < 2) {
      router.back();
      return;
    }
    setEnding(true);
    try {
      setFeedback(await aiFeedback(topic, linesRef.current));
    } catch (e) {
      setFeedbackError(e instanceof Error ? e.message : 'Could not get feedback.');
      if (e instanceof AiError && e.canUpgrade) setCanUpgrade(true);
    }
  }

  // ----- After the session: feedback -----
  if (ending) {
    return (
      <ThemedView style={styles.container}>
        <SafeAreaView style={styles.safeArea}>
          <ScrollView contentContainerStyle={styles.reportContent}>
            <ThemedText type="subtitle" style={styles.center}>
              Your feedback
            </ThemedText>
            {feedback ? (
              <FeedbackReport feedback={feedback} />
            ) : feedbackError ? (
              <ThemedText style={styles.error}>{feedbackError}</ThemedText>
            ) : (
              <View style={styles.loading}>
                <ActivityIndicator size="large" />
                <ThemedText themeColor="textSecondary">Checking your English…</ThemedText>
              </View>
            )}
          </ScrollView>
          <View style={styles.actions}>
            {(feedback || feedbackError) && (
              <>
                {canUpgrade && <Button title="⭐ Get Premium" onPress={() => router.replace('/premium')} />}
                <Button title="Practise again" onPress={() => router.replace('/practice')} />
                <Button title="Done" variant="secondary" onPress={() => router.back()} />
              </>
            )}
          </View>
        </SafeAreaView>
      </ThemedView>
    );
  }

  // ----- During the session -----
  const statusText = {
    thinking: 'Sam is thinking…',
    speaking: 'Sam is talking…',
    listening: "Listening… speak now, I'll send when you pause",
    idle: typing ? 'Type your answer' : 'Tap the mic to answer',
  }[status];

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <View style={[styles.topic, { backgroundColor: theme.backgroundElement }]}>
          <ThemedText type="smallBold" themeColor="accent">
            🤖 AI PRACTICE · TALK ABOUT
          </ThemedText>
          <ThemedText type="smallBold">{topic}</ThemedText>
        </View>

        <ScrollView
          ref={scroll}
          style={styles.chat}
          contentContainerStyle={styles.chatContent}
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}>
          {lines.map((line, i) => {
            if (line.role === 'learner') {
              return (
                <View key={i} style={[styles.bubble, styles.mine, { backgroundColor: Brand.teal }]}>
                  <ThemedText style={styles.mineText}>{line.text}</ThemedText>
                </View>
              );
            }
            // Tap one of Sam's lines to hear it again, slower.
            return (
              <Pressable
                key={i}
                accessibilityRole="button"
                accessibilityHint="Plays this line again, slower"
                onPress={() => say(line.text, true)}
                style={({ pressed }) => [
                  styles.bubble,
                  styles.theirs,
                  { backgroundColor: theme.backgroundElement, opacity: pressed ? 0.7 : 1 },
                ]}>
                <ThemedText>{line.text}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  🔊 tap to replay
                </ThemedText>
              </Pressable>
            );
          })}
          {status === 'listening' && heard !== '' && (
            <View style={[styles.bubble, styles.mine, styles.interim]}>
              <ThemedText style={styles.mineText}>{heard}</ThemedText>
            </View>
          )}
        </ScrollView>

        {error && <ThemedText style={styles.error}>{error}</ThemedText>}

        <View style={styles.controls}>
          <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
            {limitReached ? 'Daily AI limit reached' : statusText}
          </ThemedText>

          {limitReached && canUpgrade ? (
            <Button title="⭐ Get Premium for more practice" onPress={() => router.replace('/premium')} />
          ) : typing ? (
            <View style={styles.typeRow}>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder="Write your answer…"
                placeholderTextColor={theme.textSecondary}
                maxLength={600}
                editable={!limitReached}
                onSubmitEditing={() => {
                  sendLearner(draft);
                  setDraft('');
                }}
                style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]}
              />
              <Button
                title="Send"
                disabled={!draft.trim() || status === 'thinking' || limitReached}
                onPress={() => {
                  sendLearner(draft);
                  setDraft('');
                }}
              />
            </View>
          ) : (
            <Button
              title={
                status === 'listening' ? '■ Done speaking' : status === 'speaking' ? '🎙 Interrupt and answer' : '🎙 Tap to speak'
              }
              loading={status === 'thinking'}
              disabled={limitReached}
              onPress={() => (status === 'listening' ? ExpoSpeechRecognitionModule.stop() : listen())}
            />
          )}

          <View style={styles.row}>
            <Button
              title={typing ? '🎙 Speak instead' : '⌨ Type instead'}
              variant="link"
              onPress={() => {
                if (status === 'listening') ExpoSpeechRecognitionModule.abort();
                setTyping(!typing);
              }}
            />
            <Button title="End & get feedback" variant="secondary" onPress={end} style={styles.flex} />
          </View>
        </View>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  safeArea: { flex: 1, maxWidth: MaxContentWidth, padding: Spacing.four, gap: Spacing.three },
  topic: { borderRadius: Spacing.four, padding: Spacing.three, gap: Spacing.one },
  chat: { flex: 1 },
  chatContent: { gap: Spacing.two, paddingVertical: Spacing.two },
  bubble: { maxWidth: '85%', borderRadius: Spacing.four, paddingVertical: Spacing.two, paddingHorizontal: Spacing.three },
  mine: { alignSelf: 'flex-end', borderBottomRightRadius: Spacing.one },
  theirs: { alignSelf: 'flex-start', borderBottomLeftRadius: Spacing.one },
  interim: { backgroundColor: Brand.teal, opacity: 0.6 },
  mineText: { color: '#ffffff' },
  controls: { gap: Spacing.two },
  typeRow: { flexDirection: 'row', gap: Spacing.two, alignItems: 'center' },
  input: { flex: 1, minHeight: 52, paddingHorizontal: Spacing.three, borderRadius: Spacing.three, fontSize: 17 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  error: { color: Brand.danger, textAlign: 'center' },
  reportContent: { gap: Spacing.four, paddingBottom: Spacing.four },
  loading: { alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.six },
  actions: { gap: Spacing.two },
});

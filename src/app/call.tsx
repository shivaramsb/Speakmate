import {
  AudioSession,
  LiveKitRoom,
  useConnectionState,
  useLocalParticipant,
  useRemoteParticipants,
} from '@livekit/react-native';
import { router } from 'expo-router';
import { ConnectionState } from 'livekit-client';
import { useEffect, useState } from 'react';
import { PermissionsAndroid, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';

const serverUrl = process.env.EXPO_PUBLIC_LIVEKIT_URL;
// Temporary: later this token comes from our backend after matching.
const testToken = process.env.EXPO_PUBLIC_LIVEKIT_TEST_TOKEN;

async function requestMicPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true; // iOS asks automatically on first use
  const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
  return result === PermissionsAndroid.RESULTS.GRANTED;
}

export default function CallScreen() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!(await requestMicPermission())) {
        if (active) setError('Microphone permission is needed to talk.');
        return;
      }
      await AudioSession.startAudioSession();
      if (active) setReady(true);
    })();
    return () => {
      active = false;
      AudioSession.stopAudioSession();
    };
  }, []);

  if (!serverUrl || !testToken) {
    return (
      <Message text="Add EXPO_PUBLIC_LIVEKIT_URL and EXPO_PUBLIC_LIVEKIT_TEST_TOKEN to your .env file, then restart the app." />
    );
  }
  if (error) return <Message text={error} />;
  if (!ready) return <Message text="Preparing microphone…" showBack={false} />;

  return (
    <LiveKitRoom
      serverUrl={serverUrl}
      token={testToken}
      connect
      audio
      video={false}
      onError={(e) => setError(e.message)}
      onDisconnected={() => router.back()}>
      <CallView />
    </LiveKitRoom>
  );
}

function CallView() {
  const state = useConnectionState();
  const partners = useRemoteParticipants();
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();

  const status =
    state !== ConnectionState.Connected
      ? 'Connecting…'
      : partners.length === 0
        ? 'Waiting for your partner to join…'
        : `Talking with ${partners[0].name || partners[0].identity}`;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ThemedText type="subtitle" style={styles.center}>
          {status}
        </ThemedText>

        <View style={styles.controls}>
          <Pressable
            style={[styles.button, styles.secondary]}
            onPress={() => localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled)}>
            <ThemedText style={styles.buttonText}>{isMicrophoneEnabled ? 'Mute' : 'Unmute'}</ThemedText>
          </Pressable>
          <Pressable style={[styles.button, styles.danger]} onPress={() => router.back()}>
            <ThemedText style={styles.buttonText}>End call</ThemedText>
          </Pressable>
        </View>
      </SafeAreaView>
    </ThemedView>
  );
}

function Message({ text, showBack = true }: { text: string; showBack?: boolean }) {
  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ThemedText style={styles.center}>{text}</ThemedText>
        {showBack && (
          <Pressable style={[styles.button, styles.secondary]} onPress={() => router.back()}>
            <ThemedText style={styles.buttonText}>Go back</ThemedText>
          </Pressable>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.five,
    paddingHorizontal: Spacing.four,
  },
  center: { textAlign: 'center' },
  controls: { flexDirection: 'row', gap: Spacing.three },
  button: {
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.four,
    borderRadius: Spacing.five,
  },
  secondary: { backgroundColor: '#3A3F47' },
  danger: { backgroundColor: '#D93636' },
  buttonText: { color: '#ffffff', fontWeight: '600' },
});

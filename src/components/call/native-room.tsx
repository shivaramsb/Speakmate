import { AudioSession, LiveKitRoom } from '@livekit/react-native';
import { PermissionsAndroid, Platform } from 'react-native';

import type { RoomProps } from './call-screen';

/** Before connecting: microphone permission and the phone's call-audio mode. */
export async function prepareAudio() {
  if (Platform.OS === 'android') {
    const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
    if (result !== PermissionsAndroid.RESULTS.GRANTED) {
      throw new Error('Microphone permission is needed to talk. Allow it in your phone settings.');
    }
  }
  // iOS asks for the microphone automatically on first use.
  await AudioSession.startAudioSession();
}

export function cleanupAudio() {
  AudioSession.stopAudioSession();
}

/** The LiveKit room on phones (audio only). */
export function NativeRoom({ url, token, onEnd, onError, children }: RoomProps) {
  return (
    <LiveKitRoom
      serverUrl={url}
      token={token}
      connect
      audio
      video={false}
      onError={(e) => onError(e.message)}
      onDisconnected={() => onEnd('you-left')}>
      {children}
    </LiveKitRoom>
  );
}

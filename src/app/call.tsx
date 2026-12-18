import { AudioSession, LiveKitRoom } from '@livekit/react-native';
import { PermissionsAndroid, Platform } from 'react-native';

import { CallScreen, type RoomProps } from '@/components/call/call-screen';

async function prepare() {
  if (Platform.OS === 'android') {
    const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
    if (result !== PermissionsAndroid.RESULTS.GRANTED) {
      throw new Error('Microphone permission is needed to talk. Allow it in your phone settings.');
    }
  }
  // iOS asks for the microphone automatically on first use.
  await AudioSession.startAudioSession();
}

function cleanup() {
  AudioSession.stopAudioSession();
}

function NativeRoom({ url, token, onEnd, onError, children }: RoomProps) {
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

export default function NativeCallScreen() {
  return <CallScreen prepare={prepare} cleanup={cleanup} Room={NativeRoom} />;
}

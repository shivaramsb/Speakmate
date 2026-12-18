import { LiveKitRoom, RoomAudioRenderer } from '@livekit/components-react';

import { CallScreen, type RoomProps } from '@/components/call/call-screen';

// Browser version of the call screen, used for testing on a PC.
// The browser asks for microphone permission itself when the call connects.
function WebRoom({ url, token, onEnd, onError, children }: RoomProps) {
  return (
    <LiveKitRoom
      serverUrl={url}
      token={token}
      connect
      audio
      video={false}
      style={{ display: 'flex', flex: 1 }}
      onError={(e) => onError(e.message)}
      onDisconnected={() => onEnd('you-left')}>
      {/* Plays the partner's voice in the browser. */}
      <RoomAudioRenderer />
      {children}
    </LiveKitRoom>
  );
}

export default function WebCallScreen() {
  return <CallScreen Room={WebRoom} />;
}

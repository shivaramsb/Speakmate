import { LiveKitRoom, RoomAudioRenderer } from '@livekit/components-react';

import type { RoomProps } from './call-screen';

/** The LiveKit room in a browser (testing on a PC). The browser asks for the microphone itself. */
export function WebRoom({ url, token, onEnd, onError, children }: RoomProps) {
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
      {/* Plays the other people's voices in the browser. */}
      <RoomAudioRenderer />
      {children}
    </LiveKitRoom>
  );
}

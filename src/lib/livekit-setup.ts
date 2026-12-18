import { registerGlobals } from '@livekit/react-native';

// LiveKit needs its WebRTC globals installed once, before any call starts.
// Web uses livekit-setup.web.ts instead, because this native module crashes in a browser.
export function setupLiveKit() {
  registerGlobals();
}

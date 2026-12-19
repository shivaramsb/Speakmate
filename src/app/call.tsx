import { CallScreen } from '@/components/call/call-screen';
import { cleanupAudio, NativeRoom, prepareAudio } from '@/components/call/native-room';

export default function NativeCallScreen() {
  return <CallScreen prepare={prepareAudio} cleanup={cleanupAudio} Room={NativeRoom} />;
}

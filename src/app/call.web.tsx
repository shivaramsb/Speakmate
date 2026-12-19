import { CallScreen } from '@/components/call/call-screen';
import { WebRoom } from '@/components/call/web-room';

// Browser version of the call screen, used for testing on a PC.
export default function WebCallScreen() {
  return <CallScreen Room={WebRoom} />;
}

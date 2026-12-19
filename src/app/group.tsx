import { cleanupAudio, NativeRoom, prepareAudio } from '@/components/call/native-room';
import { GroupRoomScreen } from '@/components/group/group-room';

export default function NativeGroupScreen() {
  return <GroupRoomScreen prepare={prepareAudio} cleanup={cleanupAudio} Room={NativeRoom} />;
}

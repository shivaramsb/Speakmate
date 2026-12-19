import { WebRoom } from '@/components/call/web-room';
import { GroupRoomScreen } from '@/components/group/group-room';

// Browser version of a group room, used for testing on a PC.
export default function WebGroupScreen() {
  return <GroupRoomScreen Room={WebRoom} />;
}

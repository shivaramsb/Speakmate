import AsyncStorage from '@react-native-async-storage/async-storage';
import { FunctionsHttpError } from '@supabase/supabase-js';

import type { ReportReason } from '@/lib/safety';
import { supabase } from '@/lib/supabase';

export const GROUP_MAX = 5;
/** How often the room says "I'm still here". The server drops people silent for 60 s. */
export const GROUP_HEARTBEAT_MS = 20_000;

export type RoomVisibility = 'public' | 'friends';

export type GroupRoom = {
  room_id: string;
  name: string;
  description: string | null;
  visibility: RoomVisibility;
  host_name: string | null;
  members: number;
  names: string[];
  women_only: boolean;
  created_at: string;
};

export type GroupInfo = {
  room_name: string;
  name: string;
  description: string | null;
  visibility: RoomVisibility;
  locked: boolean;
  level: string;
  host_id: string | null;
  women_only: boolean;
};

export const NAME_MIN = 3;
export const NAME_MAX = 60;
export const DESCRIPTION_MAX = 200;

const MESSAGES: Record<string, string> = {
  ROOM_CLOSED: 'This room has closed.',
  ROOM_FULL: 'This room is full (5 people). Try another one or start your own.',
  ROOM_REMOVED: 'You were removed from this room.',
  ROOM_BLOCKED: "You can't join this room.",
  ROOM_OTHER_LEVEL: 'This room is for a different level.',
  ROOM_WOMEN_ONLY: 'This room is for women only.',
  ROOM_NOT_WOMEN_ONLY: 'You have women-only matching on, so you can only join women-only rooms.',
  ROOM_FRIENDS_ONLY: "This room is only for the host's friends.",
  ROOM_LOCKED: 'The host locked this room.',
  ROOM_NEW_ACCOUNT: 'New accounts can start rooms after their first call (or after 1 day). You can join rooms now!',
  ROOM_LOW_RATED: "You can't start rooms right now because of low ratings. You can still join rooms.",
  ROOM_TOO_MANY: 'You started a lot of rooms recently. Please wait a bit.',
  NAME_LENGTH: 'The room name must be 3 to 60 characters.',
  NAME_LINK: 'Links are not allowed in room names.',
  NAME_CONTACT: 'Phone numbers, emails and social accounts are not allowed in room names.',
  NAME_NOT_ALLOWED: 'That room name is not allowed. Please keep it friendly and about practising English.',
  ACCOUNT_SUSPENDED: 'Your account is paused because of reports.',
  NOT_IN_ROOM: "You're not in this room any more.",
};

function friendly(message: string): Error {
  const key = Object.keys(MESSAGES).find((k) => message.includes(k));
  return new Error(key ? MESSAGES[key] : message.replace(/^.*?: /, '') || 'Something went wrong.');
}

async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw friendly(error.message);
  return data as T;
}

async function groupFunction<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('group-room', { body });
  if (error) {
    const detail = error instanceof FunctionsHttpError ? await error.context.json().catch(() => null) : null;
    throw friendly(detail?.error ?? 'Could not reach the server. Check your internet.');
  }
  return data as T;
}

export const listGroupRooms = () => rpc<GroupRoom[]>('list_group_rooms').then((r) => r ?? []);
export const createGroupRoom = (name: string, description: string, visibility: RoomVisibility) =>
  rpc<string>('create_group_room', { p_name: name, p_description: description, p_visibility: visibility });
export const setGroupLocked = (roomId: string, locked: boolean) =>
  rpc<void>('set_group_locked', { p_room: roomId, p_locked: locked });
export const reportGroupRoom = (roomId: string, reason: ReportReason) =>
  rpc<void>('report_group_room', { p_room: roomId, p_reason: reason });
export const joinGroupRoom = (roomId: string) => rpc<void>('join_group_room', { p_room: roomId });
export const leaveGroupRoom = (roomId: string) => rpc<void>('leave_group_room', { p_room: roomId }).catch(() => {});
export const groupHeartbeat = (roomId: string) => rpc<boolean>('group_heartbeat', { p_room: roomId });
export const getGroupInfo = (roomId: string) =>
  rpc<GroupInfo[]>('group_room_info', { p_room: roomId }).then((r) => r?.[0] ?? null);
export const blockGroupMember = (roomId: string, userId: string) =>
  rpc<void>('block_group_member', { p_room: roomId, p_user: userId });

export const getGroupToken = (roomId: string) =>
  groupFunction<{ token: string; url: string }>({ action: 'token', roomId });
export const removeGroupMember = (roomId: string, userId: string) =>
  groupFunction<{ ok: boolean }>({ action: 'remove', roomId, userId });
export const muteGroupMember = (roomId: string, userId: string) =>
  groupFunction<{ ok: boolean }>({ action: 'mute', roomId, userId });
export const reportGroupMember = (roomId: string, userId: string, reason: ReportReason, details: string) =>
  groupFunction<{ ok: boolean; removed: boolean }>({ action: 'report', roomId, userId, reason, details });

// ---------- Room rules (agreed once per device) ----------

export const ROOM_RULES = [
  '🗣️ English only, and be kind. Everyone is learning.',
  '🙋 Take turns. Ask others questions and let everyone speak.',
  '🔒 Never share your phone number, social media, address or money details.',
  '🚫 No dating, flirting, sexual talk, hate or bullying.',
  '⚠️ Tap anyone to mute, block or report them. 2 reports remove someone from the room.',
];

const RULES_KEY = 'speakmate.groupRulesAccepted';

export async function hasAcceptedRoomRules(): Promise<boolean> {
  return (await AsyncStorage.getItem(RULES_KEY)) === 'yes';
}

export async function acceptRoomRules(): Promise<void> {
  await AsyncStorage.setItem(RULES_KEY, 'yes');
}

// ---------- Live room signals (raise hand, reactions) over LiveKit data ----------

export const REACTIONS = ['👏', '😂', '👍', '❤️', '🤔'] as const;
/** One byte per message: 1 = hand up, 2 = hand down, 10+ = reaction index. */
export const SIGNAL = { handUp: 1, handDown: 2, reactionBase: 10 } as const;

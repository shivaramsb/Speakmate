import type { RealtimeChannel } from '@supabase/supabase-js';

import { supabase } from '@/lib/supabase';

export type FriendRow = {
  friend_id: string;
  display_name: string;
  status: 'pending' | 'accepted';
  requested_by_me: boolean;
  /** The call they met in; used for "Report". */
  match_id: string | null;
  last_message: string | null;
  last_message_at: string | null;
  last_message_mine: boolean | null;
  unread: number;
};

export type Message = {
  id: number;
  sender_id: string;
  recipient_id: string;
  body: string;
  created_at: string;
  read_at: string | null;
};

/** Turns database errors into short messages people understand. */
function friendly(error: { message: string }): Error {
  const m = error.message;
  if (m.includes('LINKS_NOT_ALLOWED')) return new Error('Links are not allowed in messages, to keep everyone safe from scams.');
  if (m.includes('NOT_TAKING_CALLS')) return new Error("They aren't taking calls right now. Send a message instead.");
  if (m.includes('TOO_MANY_REQUESTS')) return new Error('You have too many requests waiting. Try again later.');
  return new Error(m.replace(/^.*?: /, '') || 'Something went wrong.');
}

/** Tells the friend's phone (push notification). Never blocks the action itself. */
export function notifyFriend(type: 'request' | 'accepted' | 'message' | 'call', friendId: string, matchId?: string) {
  supabase.functions.invoke('friend-notify', { body: { type, friendId, matchId } }).catch(() => {});
}

export async function listFriends(): Promise<FriendRow[]> {
  const { data, error } = await supabase.rpc('list_friends');
  if (error) throw friendly(error);
  return (data as FriendRow[]) ?? [];
}

/** Sends a friend request to the person from this call. */
export async function sendFriendRequest(matchId: string, partnerId?: string): Promise<'pending' | 'accepted' | 'friends'> {
  const { data, error } = await supabase.rpc('send_friend_request', { p_match_id: matchId });
  if (error) throw friendly(error);
  const status = data as 'pending' | 'accepted' | 'friends';
  if (partnerId && status !== 'friends') notifyFriend(status === 'accepted' ? 'accepted' : 'request', partnerId);
  return status;
}

export async function respondFriendRequest(fromId: string, accept: boolean): Promise<void> {
  const { error } = await supabase.rpc('respond_friend_request', { p_from: fromId, p_accept: accept });
  if (error) throw friendly(error);
  if (accept) notifyFriend('accepted', fromId);
}

/** Unfriend, or cancel a request you sent. */
export async function removeFriend(friendId: string): Promise<void> {
  const { error } = await supabase.rpc('remove_friend', { p_friend: friendId });
  if (error) throw friendly(error);
}

const PAGE = 50;

/** The latest messages with a friend (oldest first), or older ones before `before`. */
export async function getMessages(me: string, friendId: string, before?: string): Promise<Message[]> {
  let query = supabase
    .from('messages')
    .select('id, sender_id, recipient_id, body, created_at, read_at')
    .or(`and(sender_id.eq.${me},recipient_id.eq.${friendId}),and(sender_id.eq.${friendId},recipient_id.eq.${me})`)
    .order('created_at', { ascending: false })
    .limit(PAGE);
  if (before) query = query.lt('created_at', before);
  const { data, error } = await query;
  if (error) throw friendly(error);
  return ((data as Message[]) ?? []).reverse();
}

export async function sendMessage(friendId: string, body: string): Promise<{ id: number; created_at: string }> {
  const { data, error } = await supabase.rpc('send_message', { p_to: friendId, p_body: body });
  if (error) throw friendly(error);
  notifyFriend('message', friendId);
  return (data as { id: number; created_at: string }[])[0];
}

export async function markRead(friendId: string): Promise<void> {
  await supabase.rpc('mark_read', { p_friend: friendId });
}

/** False when the friend chose "Who can call me: Nobody". */
export async function friendTakesCalls(friendId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('friend_takes_calls', { p_friend: friendId });
  if (error) return true; // let the server decide when they press Call
  return data === true;
}

/** Starts ringing a friend. Returns the call to open. */
export async function startFriendCall(friendId: string): Promise<string> {
  const { data, error } = await supabase.rpc('start_friend_call', { p_friend: friendId });
  if (error) throw friendly(error);
  const matchId = (data as { match_id: string }[])[0].match_id;
  notifyFriend('call', friendId, matchId);
  return matchId;
}

/** Live: calls `onMessage` for every new message sent to me (any friend). */
export function onNewMessages(me: string, onMessage: (m: Message) => void): () => void {
  const channel: RealtimeChannel = supabase
    .channel(`messages-${me}-${Math.random().toString(36).slice(2)}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'messages', filter: `recipient_id=eq.${me}` },
      (payload) => onMessage(payload.new as Message),
    )
    .subscribe();
  return () => {
    supabase.removeChannel(channel);
  };
}

/** Live: calls `onCall` when a friend starts calling me. */
export function onIncomingCalls(me: string, onCall: (matchId: string) => void): () => void {
  const channel = supabase
    .channel(`calls-${me}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'matches', filter: `user_b=eq.${me}` },
      (payload) => {
        const row = payload.new as { id: string; kind: string; created_at: string };
        if (row.kind === 'friend' && Date.now() - new Date(row.created_at).getTime() < 30_000) onCall(row.id);
      },
    )
    .subscribe();
  return () => {
    supabase.removeChannel(channel);
  };
}

/** Live: calls `onEnded` when this call is ended (e.g. the friend declined). */
export function onCallEnded(matchId: string, onEnded: () => void): () => void {
  const channel = supabase
    .channel(`match-${matchId}-${Math.random().toString(36).slice(2)}`)
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'matches', filter: `id=eq.${matchId}` },
      (payload) => {
        if ((payload.new as { ended_at: string | null }).ended_at) onEnded();
      },
    )
    .subscribe();
  return () => {
    supabase.removeChannel(channel);
  };
}

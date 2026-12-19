import { FunctionsHttpError } from '@supabase/supabase-js';

import { supabase } from '@/lib/supabase';

export type Match = { matchId: string; roomName: string };

/** Joins the waiting line (or refreshes our place in it). Returns a match once paired. */
export async function findMatch(): Promise<Match | null> {
  const { data, error } = await supabase.rpc('find_match');
  if (error) throw error;
  const row = (data as { match_id: string; room_name: string }[] | null)?.[0];
  return row ? { matchId: row.match_id, roomName: row.room_name } : null;
}

/** Leaves the waiting line. Safe to call when not in it. */
export async function leaveQueue(): Promise<void> {
  const { error } = await supabase.rpc('leave_queue');
  if (error) console.warn('leave_queue failed', error.message);
}

/** Marks a call as finished. Safe to call more than once. */
export async function endMatch(matchId: string): Promise<void> {
  const { error } = await supabase.rpc('end_match', { p_match_id: matchId });
  if (error) console.warn('end_match failed', error.message);
}

/** Asks our server for a LiveKit token for this match. */
export async function getCallToken(matchId: string): Promise<{ token: string; url: string }> {
  const { data, error } = await supabase.functions.invoke('livekit-token', { body: { matchId } });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const body = await error.context.json().catch(() => null);
      throw new Error(body?.error ?? 'Could not start the call.');
    }
    throw new Error('Could not reach the server. Check your internet connection.');
  }
  return data as { token: string; url: string };
}

export type PartnerCard = { display_name: string; interests: string[]; occupation: string | null; goals: string[] };

/** What the user may see about their partner in this call (name, interests, what they do, goals). */
export async function getPartnerCard(matchId: string): Promise<PartnerCard | null> {
  const { data, error } = await supabase.rpc('partner_card', { p_match_id: matchId });
  if (error) return null;
  return ((data as PartnerCard[] | null) ?? [])[0] ?? null;
}

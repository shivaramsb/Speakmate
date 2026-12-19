import { supabase } from '@/lib/supabase';

export type HistoryItem = {
  match_id: string;
  partner_name: string;
  kind: 'random' | 'friend';
  started_at: string;
  minutes: number;
  topics: string[];
  partner_id: string;
  friend_status: 'accepted' | 'pending' | null;
  can_add_friend: boolean;
};

/** My last 50 calls (blocked people are left out). */
export async function getCallHistory(): Promise<HistoryItem[]> {
  const { data, error } = await supabase.rpc('call_history');
  if (error) throw error;
  return (data as HistoryItem[]) ?? [];
}

/** Remembers a topic card shown in this call, for the history. */
export function noteTopic(matchId: string, topic: string): void {
  supabase.rpc('add_match_topic', { p_match_id: matchId, p_topic: topic }).then(
    () => {},
    () => {},
  );
}

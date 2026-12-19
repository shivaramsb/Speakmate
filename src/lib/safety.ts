import { supabase } from '@/lib/supabase';

export const REPORT_REASONS = [
  { value: 'abusive', label: 'Rude, abusive or harassing' },
  { value: 'sexual', label: 'Sexual or inappropriate content' },
  { value: 'hate', label: 'Hate speech or discrimination' },
  { value: 'spam', label: 'Spam, scam or selling something' },
  { value: 'underage', label: 'Seems to be under 18' },
  { value: 'fake_profile', label: 'Fake profile (e.g. not a woman in women-only)' },
  { value: 'other', label: 'Something else' },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]['value'];

export type BlockedUser = { userId: string; displayName: string; blockedAt: string };

/** Reports the other person in this match. The server also blocks them. */
export async function reportUser(matchId: string, reason: ReportReason, details: string): Promise<void> {
  const { error } = await supabase.rpc('report_user', {
    p_match_id: matchId,
    p_reason: reason,
    p_details: details,
  });
  if (error) throw new Error('Could not send the report. Please try again.');
}

/** Blocks the other person in this match so you are never matched again. */
export async function blockUser(matchId: string): Promise<void> {
  const { error } = await supabase.rpc('block_user', { p_match_id: matchId });
  if (error) throw new Error('Could not block. Please try again.');
}

export async function listBlocked(): Promise<BlockedUser[]> {
  const { data, error } = await supabase.rpc('list_blocked');
  if (error) throw new Error('Could not load blocked users.');
  return ((data ?? []) as { user_id: string; display_name: string; blocked_at: string }[]).map((row) => ({
    userId: row.user_id,
    displayName: row.display_name,
    blockedAt: row.blocked_at,
  }));
}

export async function unblockUser(userId: string): Promise<void> {
  const { error } = await supabase.rpc('unblock_user', { p_user_id: userId });
  if (error) throw new Error('Could not unblock. Please try again.');
}

/** find_match fails with this when the account is suspended. Returns the end date, or null. */
export function suspendedUntil(error: unknown): string | null {
  const message = error instanceof Error ? error.message : String((error as { message?: string })?.message ?? '');
  const match = message.match(/ACCOUNT_SUSPENDED until (\S+)/);
  return match ? match[1] : null;
}

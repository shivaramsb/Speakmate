import { supabase } from '@/lib/supabase';

export type MyInvite = {
  code: string;
  /** Friends who used my code. */
  invited: number;
  /** Of those, how many finished a call (each gave me 7 days). */
  rewarded: number;
  /** I can still enter someone else's code (new account, not used one yet). */
  canRedeem: boolean;
  /** Free Premium from invites ends at this time (null if none left). */
  freeUntil: Date | null;
};

export const INVITE_DAYS = 7;
export const MAX_INVITE_REWARDS = 10;

export async function getMyInvite(): Promise<MyInvite> {
  const { data, error } = await supabase.rpc('my_invite');
  if (error) throw error;
  const row = (data as Record<string, unknown>[])[0] ?? {};
  return {
    code: String(row.code ?? ''),
    invited: Number(row.invited ?? 0),
    rewarded: Number(row.rewarded ?? 0),
    canRedeem: Boolean(row.can_redeem),
    freeUntil: row.free_until ? new Date(String(row.free_until)) : null,
  };
}

export async function redeemInvite(code: string): Promise<void> {
  const { error } = await supabase.rpc('redeem_invite', { p_code: code.trim().toUpperCase() });
  if (!error) return;
  const m = error.message;
  if (m.includes('INVITE_NOT_FOUND')) throw new Error('That code doesn’t exist. Check the letters and try again.');
  if (m.includes('INVITE_OWN_CODE')) throw new Error('That’s your own code. Share it with a friend instead!');
  if (m.includes('INVITE_ALREADY_USED')) throw new Error('You have already used an invite code.');
  if (m.includes('INVITE_TOO_LATE')) throw new Error('Invite codes can only be used in your first 14 days.');
  throw new Error('Could not use the code. Please try again.');
}

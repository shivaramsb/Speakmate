// Shared by revenuecat-webhook and sync-premium: asks RevenueCat whether a user has
// Premium right now and saves the answer in public.premium.
// Secret needed: REVENUECAT_SECRET_KEY (RevenueCat > Project settings > API keys > secret key)
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

/** The entitlement id set up in RevenueCat. Keep in sync with src/constants/plans.ts. */
export const ENTITLEMENT = 'premium';
const LIFETIME = '9999-12-31T00:00:00Z';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Our app logs users in to RevenueCat with their Supabase user id; skip anything else. */
export function isOurUserId(id: unknown): id is string {
  return typeof id === 'string' && UUID.test(id);
}

export async function refreshPremium(admin: SupabaseClient, userId: string): Promise<boolean> {
  const key = Deno.env.get('REVENUECAT_SECRET_KEY');
  if (!key) throw new Error('REVENUECAT_SECRET_KEY is not set');

  const res = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(userId)}`, {
    headers: { Authorization: `Bearer ${key}` },
  });
  if (!res.ok) throw new Error(`RevenueCat answered ${res.status}`);
  const body = await res.json();

  const entitlement = body?.subscriber?.entitlements?.[ENTITLEMENT];
  // expires_date is null for lifetime purchases.
  const expiresAt: string | null = entitlement ? (entitlement.expires_date ?? LIFETIME) : null;
  const active = expiresAt !== null && new Date(expiresAt) > new Date();

  const { error } = await admin.from('premium').upsert({
    user_id: userId,
    expires_at: expiresAt,
    product_id: entitlement?.product_identifier ?? null,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
  return active;
}

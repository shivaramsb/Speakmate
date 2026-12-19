// Supabase Edge Function: RevenueCat calls this when a subscription changes
// (bought, renewed, cancelled, expired, billing problem, moved to another account).
// Deployed with --no-verify-jwt: RevenueCat has no Supabase login, so we check our own
// shared secret instead. In RevenueCat > Integrations > Webhooks, set the
// Authorization header to:  Bearer <REVENUECAT_WEBHOOK_SECRET>
// Secrets needed: REVENUECAT_WEBHOOK_SECRET, REVENUECAT_SECRET_KEY
import { withSupabase } from 'npm:@supabase/server@1';

import { isOurUserId, refreshPremium } from '../_shared/premium.ts';

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export default {
  fetch: withSupabase({ auth: 'none' }, async (req, ctx) => {
    const secret = Deno.env.get('REVENUECAT_WEBHOOK_SECRET');
    const given = req.headers.get('authorization') ?? '';
    if (!secret || !sameText(given, `Bearer ${secret}`)) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    const event = body?.event;
    if (!event) return Response.json({ error: 'No event' }, { status: 400 });

    // Every account the event touches; a TRANSFER moves Premium from one account to another.
    const ids = new Set<string>(
      [event.app_user_id, event.original_app_user_id, ...(event.aliases ?? []),
        ...(event.transferred_from ?? []), ...(event.transferred_to ?? [])].filter(isOurUserId),
    );

    for (const id of ids) {
      try {
        await refreshPremium(ctx.supabaseAdmin, id);
      } catch (e) {
        console.error('Could not refresh premium for', id, e);
        // 500 makes RevenueCat retry later.
        return Response.json({ error: 'Refresh failed' }, { status: 500 });
      }
    }
    return Response.json({ ok: true, users: ids.size });
  }),
};

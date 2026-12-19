// Supabase Edge Function: the app calls this right after a purchase or "Restore purchases",
// so Premium unlocks at once instead of waiting for RevenueCat's webhook.
// Response: { "premium": true | false }
import { withSupabase } from 'npm:@supabase/server@1';

import { refreshPremium } from '../_shared/premium.ts';

export default {
  fetch: withSupabase({ auth: 'user' }, async (_req, ctx) => {
    const userId: string | undefined = ctx.userClaims?.id ?? ctx.jwtClaims?.sub;
    if (!userId) return Response.json({ error: 'Not signed in' }, { status: 401 });
    try {
      const premium = await refreshPremium(ctx.supabaseAdmin, userId);
      return Response.json({ premium });
    } catch (e) {
      console.error('sync-premium failed', e);
      return Response.json({ error: 'Could not check your subscription. Please try again.' }, { status: 502 });
    }
  }),
};

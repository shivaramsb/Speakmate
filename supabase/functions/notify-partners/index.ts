// Supabase Edge Function: a user has been searching for a while with no match, so alert a few
// offline users at the same level ("Someone wants to practise!").
// Who gets alerted and all rate limits are decided in SQL (claim_partner_alert_targets).
// Request: POST (no body), sent by the app with the user's login.
import { withSupabase } from 'npm:@supabase/server@1';

const LEVEL_NAMES: Record<string, string> = {
  beginner: 'beginner',
  intermediate: 'intermediate',
  advanced: 'advanced',
};

type Ticket = { status: 'ok' | 'error'; details?: { error?: string } };

export default {
  fetch: withSupabase({ auth: 'user' }, async (_req, ctx) => {
    const userId: string | undefined = ctx.userClaims?.id ?? ctx.jwtClaims?.sub;
    if (!userId) return Response.json({ error: 'Not signed in' }, { status: 401 });

    const admin = ctx.supabaseAdmin;
    const [{ data: targets, error }, { data: me }] = await Promise.all([
      admin.rpc('claim_partner_alert_targets', { p_searcher: userId }),
      admin.from('profiles').select('level').eq('id', userId).maybeSingle(),
    ]);
    if (error) return Response.json({ error: error.message }, { status: 500 });

    const rows = (targets ?? []) as { user_id: string; token: string }[];
    if (rows.length === 0) return Response.json({ sent: 0 });

    const level = LEVEL_NAMES[me?.level ?? ''] ?? '';
    const messages = rows.map((row) => ({
      to: row.token,
      title: '👋 Someone wants to practise!',
      body: `A ${level} speaker is looking for a partner right now. Tap to talk.`,
      data: { url: '/search' },
      channelId: 'partners',
      priority: 'high',
      ttl: 120, // a stale "someone is waiting" alert is useless
    }));

    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify(messages), // at most 20, below Expo's 100-per-request limit
    });
    const result = await res.json().catch(() => null);
    const tickets: Ticket[] = result?.data ?? [];

    // Forget tokens of uninstalled apps.
    const dead = rows
      .filter((_, i) => tickets[i]?.details?.error === 'DeviceNotRegistered')
      .map((row) => row.token);
    if (dead.length) await admin.from('push_tokens').delete().in('token', dead);

    return Response.json({ sent: tickets.filter((t) => t.status === 'ok').length });
  }),
};

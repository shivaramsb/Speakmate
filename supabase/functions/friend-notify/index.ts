// Supabase Edge Function: push notifications between friends.
// Request (POST, with the user's login): { "type": "request" | "accepted" | "message" | "call", "friendId": "...", "matchId"?: "..." }
// Every type is checked against the database first, so nobody can push to strangers.
// Message pushes never include the text (privacy on the lock screen) and are sent at most
// once a minute per friend.
import { withSupabase } from 'npm:@supabase/server@1';

const json = (body: unknown, status = 200) => Response.json(body, { status });

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
    const me: string | undefined = ctx.userClaims?.id ?? ctx.jwtClaims?.sub;
    if (!me) return json({ error: 'Not signed in' }, 401);

    const body = await req.json().catch(() => ({}));
    const type = body?.type;
    const friendId = typeof body?.friendId === 'string' ? body.friendId : '';
    if (!friendId || !['request', 'accepted', 'message', 'call'].includes(type)) {
      return json({ error: 'Bad request' }, 400);
    }

    const admin = ctx.supabaseAdmin;
    const [a, b] = me < friendId ? [me, friendId] : [friendId, me];
    const { data: friendship } = await admin
      .from('friendships')
      .select('status, requested_by, a_notified_at, b_notified_at')
      .eq('user_a', a)
      .eq('user_b', b)
      .maybeSingle();
    const { data: blocked } = await admin.rpc('is_blocked_pair', { p_a: me, p_b: friendId });
    if (blocked === true) return json({ sent: 0 });

    let title = '';
    let text = '';
    let url = '/friends';
    let channelId = 'friends';
    const { data: meProfile } = await admin.from('profiles').select('display_name').eq('id', me).maybeSingle();
    const name = meProfile?.display_name ?? 'Someone';

    if (type === 'request') {
      if (friendship?.status !== 'pending' || friendship.requested_by !== me) return json({ sent: 0 });
      title = '👋 New friend request';
      text = `${name} wants to add you as a friend on SpeakMate.`;
    } else if (type === 'accepted') {
      if (friendship?.status !== 'accepted') return json({ sent: 0 });
      title = '🎉 Friend request accepted';
      text = `You and ${name} are now friends. Say hello!`;
      url = `/chat?friendId=${me}&name=${encodeURIComponent(name)}`;
    } else if (type === 'message') {
      if (friendship?.status !== 'accepted') return json({ sent: 0 });
      // At most one push a minute per friend: the column is for the person being notified.
      const column = friendId === a ? 'a_notified_at' : 'b_notified_at';
      const last = friendship[column] as string | null;
      if (last && Date.now() - new Date(last).getTime() < 60_000) return json({ sent: 0 });
      await admin.from('friendships').update({ [column]: new Date().toISOString() }).eq('user_a', a).eq('user_b', b);
      title = `💬 New message from ${name}`;
      text = 'Open SpeakMate to read it.';
      url = `/chat?friendId=${me}&name=${encodeURIComponent(name)}`;
    } else {
      if (friendship?.status !== 'accepted') return json({ sent: 0 });
      const matchId = typeof body?.matchId === 'string' ? body.matchId : '';
      const { data: match } = await admin
        .from('matches')
        .select('user_a, user_b, kind, created_at, ended_at')
        .eq('id', matchId)
        .maybeSingle();
      const fresh = match && Date.now() - new Date(match.created_at).getTime() < 60_000;
      if (!match || match.kind !== 'friend' || match.user_a !== me || match.user_b !== friendId || match.ended_at || !fresh) {
        return json({ sent: 0 });
      }
      title = `📞 ${name} is calling`;
      text = 'Tap to answer.';
      url = `/incoming?matchId=${matchId}`;
      channelId = 'calls';
    }

    const { data: tokens } = await admin.from('push_tokens').select('token').eq('user_id', friendId);
    if (!tokens?.length) return json({ sent: 0 });

    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify(
        tokens.map((t) => ({
          to: t.token,
          title,
          body: text,
          data: { url },
          channelId,
          priority: 'high',
          ...(type === 'call' ? { ttl: 30 } : {}), // a missed ring is useless later
        })),
      ),
    });
    const result = await res.json().catch(() => null);
    const tickets: { status: string; details?: { error?: string } }[] = result?.data ?? [];
    const dead = tokens.filter((_, i) => tickets[i]?.details?.error === 'DeviceNotRegistered').map((t) => t.token);
    if (dead.length) await admin.from('push_tokens').delete().in('token', dead);
    return json({ sent: tickets.filter((t) => t.status === 'ok').length });
  }),
};

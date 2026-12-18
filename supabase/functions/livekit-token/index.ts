// Supabase Edge Function: gives a signed-in user a LiveKit token for a call they are part of.
// Request:  POST { "matchId": "<uuid>" }  (supabase.functions.invoke sends the user's login token)
// Response: { "token": "<jwt>", "url": "wss://..." }
// Secrets needed (supabase secrets set): LIVEKIT_API_KEY, LIVEKIT_API_SECRET, LIVEKIT_URL
import { withSupabase } from 'npm:@supabase/server@1';
import { AccessToken } from 'npm:livekit-server-sdk@2';

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
    const apiKey = Deno.env.get('LIVEKIT_API_KEY');
    const apiSecret = Deno.env.get('LIVEKIT_API_SECRET');
    const url = Deno.env.get('LIVEKIT_URL');
    if (!apiKey || !apiSecret || !url) {
      return Response.json({ error: 'Server is missing LiveKit settings' }, { status: 500 });
    }

    const body = await req.json().catch(() => ({}));
    const matchId = body?.matchId;
    if (typeof matchId !== 'string') {
      return Response.json({ error: 'matchId is required' }, { status: 400 });
    }

    const userId: string | undefined = ctx.userClaims?.id ?? ctx.jwtClaims?.sub;
    if (!userId) {
      return Response.json({ error: 'Not signed in' }, { status: 401 });
    }

    // ctx.supabase runs as this user, so Row Level Security only returns matches they are part of.
    const { data: match, error } = await ctx.supabase
      .from('matches')
      .select('room_name, ended_at')
      .eq('id', matchId)
      .maybeSingle();
    if (error) return Response.json({ error: error.message }, { status: 500 });
    if (!match) return Response.json({ error: 'Match not found' }, { status: 404 });
    if (match.ended_at) return Response.json({ error: 'This call has ended' }, { status: 410 });

    const { data: profile } = await ctx.supabase
      .from('profiles')
      .select('display_name')
      .eq('id', userId)
      .maybeSingle();

    const token = new AccessToken(apiKey, apiSecret, {
      identity: userId,
      name: profile?.display_name ?? 'Partner',
      ttl: '1h',
    });
    token.addGrant({ room: match.room_name, roomJoin: true, canPublish: true, canSubscribe: true });

    return Response.json({ token: await token.toJwt(), url });
  }),
};

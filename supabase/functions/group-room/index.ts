// Supabase Edge Function: group rooms ("English club").
// Request: POST { action, roomId, userId?, reason?, details? } with the user's login.
//   token  -> { token, url }   a LiveKit token for a room I'm in (checked in SQL)
//   remove -> { ok }           host removes someone; they are disconnected right away
//   mute   -> { ok }           host mutes someone's microphone (they can unmute themselves)
//   report -> { ok, removed }  report someone (also blocks); removed if 2 people in the room reported them
// Secrets needed: LIVEKIT_API_KEY, LIVEKIT_API_SECRET, LIVEKIT_URL (same as livekit-token).
import { withSupabase } from 'npm:@supabase/server@1';
import { AccessToken, RoomServiceClient, TrackSource } from 'npm:livekit-server-sdk@2';

const REASONS = ['abusive', 'sexual', 'hate', 'spam', 'underage', 'fake_profile', 'other'];

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
    const apiKey = Deno.env.get('LIVEKIT_API_KEY');
    const apiSecret = Deno.env.get('LIVEKIT_API_SECRET');
    const url = Deno.env.get('LIVEKIT_URL');
    if (!apiKey || !apiSecret || !url) {
      return Response.json({ error: 'Server is missing LiveKit settings' }, { status: 500 });
    }
    const userId: string | undefined = ctx.userClaims?.id ?? ctx.jwtClaims?.sub;
    if (!userId) return Response.json({ error: 'Not signed in' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const { action, roomId, userId: otherId } = body ?? {};
    if (typeof roomId !== 'string') return Response.json({ error: 'roomId is required' }, { status: 400 });

    const rooms = new RoomServiceClient(url.replace(/^ws/, 'http'), apiKey, apiSecret);
    // Disconnects someone from the LiveKit room (ignore "not connected").
    const kick = async (roomName: string, identity: string) => {
      await rooms.removeParticipant(roomName, identity).catch(() => {});
    };

    if (action === 'token') {
      // ctx.supabase runs as this user: group_room_info fails unless they're really in the room.
      const { data, error } = await ctx.supabase.rpc('group_room_info', { p_room: roomId });
      if (error) return Response.json({ error: error.message }, { status: 403 });
      const room = (data as { room_name: string }[])[0];
      if (!room) return Response.json({ error: 'Room not found' }, { status: 404 });

      const { data: profile } = await ctx.supabase.from('profiles').select('display_name').eq('id', userId).maybeSingle();
      const token = new AccessToken(apiKey, apiSecret, {
        identity: userId,
        name: profile?.display_name ?? 'Member',
        ttl: '15m', // short: someone removed can't keep reconnecting with an old token
      });
      token.addGrant({ room: room.room_name, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true });
      return Response.json({ token: await token.toJwt(), url });
    }

    if (typeof otherId !== 'string') return Response.json({ error: 'userId is required' }, { status: 400 });

    if (action === 'remove') {
      const { data: roomName, error } = await ctx.supabase.rpc('remove_group_member', { p_room: roomId, p_user: otherId });
      if (error) return Response.json({ error: error.message }, { status: 403 });
      await kick(roomName as string, otherId);
      return Response.json({ ok: true });
    }

    if (action === 'mute') {
      const { data: roomName, error } = await ctx.supabase.rpc('group_host_room', { p_room: roomId, p_user: otherId });
      if (error) return Response.json({ error: error.message }, { status: 403 });
      const person = await rooms.getParticipant(roomName as string, otherId).catch(() => null);
      const mic = person?.tracks.find((t) => t.source === TrackSource.MICROPHONE);
      if (!mic) return Response.json({ error: 'Their microphone is already off.' }, { status: 404 });
      await rooms.mutePublishedTrack(roomName as string, otherId, mic.sid, true);
      return Response.json({ ok: true });
    }

    if (action === 'report') {
      const reason = REASONS.includes(body.reason) ? body.reason : 'other';
      const details = typeof body.details === 'string' ? body.details.slice(0, 500) : null;
      const { data: roomName, error } = await ctx.supabase.rpc('report_group_member', {
        p_room: roomId,
        p_user: otherId,
        p_reason: reason,
        p_details: details,
      });
      if (error) return Response.json({ error: error.message }, { status: 403 });
      if (roomName) await kick(roomName as string, otherId);
      return Response.json({ ok: true, removed: Boolean(roomName) });
    }

    return Response.json({ error: 'Unknown action' }, { status: 400 });
  }),
};

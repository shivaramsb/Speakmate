// Supabase Edge Function: AI feedback on a call with a real person.
// Only the caller's OWN microphone track is recorded, and only after they turn it on.
//   { "action": "start",   "matchId": "...", "trackSid": "TR_..." }  -> starts recording their mic track
//   { "action": "finish",  "matchId": "..." }  -> stops, transcribes, deletes the audio, returns { feedback }
//   { "action": "discard", "matchId": "..." }  -> stops and deletes without feedback
// Secrets needed: LIVEKIT_API_KEY, LIVEKIT_API_SECRET, LIVEKIT_URL, ANTHROPIC_API_KEY,
//   DEEPGRAM_API_KEY (speech-to-text), STORAGE_S3_ACCESS_KEY + STORAGE_S3_SECRET_KEY
//   (Supabase > Storage > S3 configuration), optional STORAGE_S3_REGION (default eu-west-1).
import Anthropic from 'npm:@anthropic-ai/sdk@1';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { withSupabase } from 'npm:@supabase/server@1';
import {
  DirectFileOutput,
  EgressClient,
  EgressStatus,
  RoomServiceClient,
  S3Upload,
  TrackType,
} from 'npm:livekit-server-sdk@2';

import { FEEDBACK_SCHEMA, feedbackSystem, textOf } from '../_shared/feedback.ts';
import { LIMITS } from '../_shared/limits.ts';

const BUCKET = 'call-audio';
const MODEL = 'claude-opus-5-5';
const MIN_WORDS = 25; // less than this is not enough to judge
const MAX_TRANSCRIPT = 12_000; // characters sent to Claude (~20 minutes of talking)

const json = (body: unknown, status = 200) => Response.json(body, { status });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function settings() {
  const lkUrl = Deno.env.get('LIVEKIT_URL') ?? '';
  const s = {
    lkHost: lkUrl.replace(/^ws/, 'http'),
    lkKey: Deno.env.get('LIVEKIT_API_KEY') ?? '',
    lkSecret: Deno.env.get('LIVEKIT_API_SECRET') ?? '',
    anthropic: Deno.env.get('ANTHROPIC_API_KEY') ?? '',
    deepgram: Deno.env.get('DEEPGRAM_API_KEY') ?? '',
    s3Key: Deno.env.get('STORAGE_S3_ACCESS_KEY') ?? '',
    s3Secret: Deno.env.get('STORAGE_S3_SECRET_KEY') ?? '',
    s3Region: Deno.env.get('STORAGE_S3_REGION') ?? 'eu-west-1',
    // https://<ref>.supabase.co -> https://<ref>.storage.supabase.co/storage/v1/s3
    s3Endpoint: (Deno.env.get('SUPABASE_URL') ?? '').replace('.supabase.co', '.storage.supabase.co') + '/storage/v1/s3',
  };
  const ready = Object.entries(s).every(([k, v]) => k === 's3Region' || v.length > 0);
  return { ...s, ready };
}

type Recording = { match_id: string; user_id: string; egress_id: string; file_path: string };

/** Stops a recording if it is still running. Errors are ignored (it may have ended already). */
async function stopRecording(egress: EgressClient, egressId: string) {
  try {
    await egress.stopEgress(egressId);
  } catch {
    // Already stopped.
  }
}

/** Stops and deletes a recording and its file. */
async function removeRecording(admin: SupabaseClient, egress: EgressClient, rec: Recording) {
  await stopRecording(egress, rec.egress_id);
  await admin.storage.from(BUCKET).remove([rec.file_path]);
  await admin.from('call_recordings').delete().eq('match_id', rec.match_id).eq('user_id', rec.user_id);
}

/** Waits until LiveKit has finished writing the file (it uploads it after the recording stops). */
async function waitForFile(egress: EgressClient, egressId: string): Promise<boolean> {
  let stopped = false;
  for (let i = 0; i < 20; i++) {
    const [info] = await egress.listEgress({ egressId });
    const status = info?.status;
    if (status === EgressStatus.EGRESS_COMPLETE || status === EgressStatus.EGRESS_LIMIT_REACHED) return true;
    if (status === EgressStatus.EGRESS_FAILED || status === EgressStatus.EGRESS_ABORTED) return false;
    if (!stopped && (status === EgressStatus.EGRESS_STARTING || status === EgressStatus.EGRESS_ACTIVE)) {
      await stopRecording(egress, egressId);
      stopped = true;
    }
    await sleep(1500);
  }
  return false;
}

async function transcribe(apiKey: string, audio: Blob): Promise<string> {
  const res = await fetch(
    'https://api.deepgram.com/v1/listen?model=nova-3&language=en&smart_format=true&filler_words=true',
    { method: 'POST', headers: { Authorization: `Token ${apiKey}`, 'Content-Type': 'audio/ogg' }, body: audio },
  );
  if (!res.ok) throw new Error(`Speech-to-text failed (${res.status})`);
  const body = await res.json();
  return String(body?.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? '').trim();
}

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
    const userId: string | undefined = ctx.userClaims?.id ?? ctx.jwtClaims?.sub;
    if (!userId) return json({ error: 'Not signed in' }, 401);

    const cfg = settings();
    if (!cfg.ready) return json({ error: 'AI feedback on calls is not set up yet.' }, 503);

    const body = await req.json().catch(() => ({}));
    const action = body?.action;
    const matchId = typeof body?.matchId === 'string' ? body.matchId : '';
    if (!matchId || !['start', 'finish', 'discard'].includes(action)) return json({ error: 'Bad request' }, 400);

    const admin = ctx.supabaseAdmin;
    const egress = new EgressClient(cfg.lkHost, cfg.lkKey, cfg.lkSecret);
    const { data: rec } = await admin
      .from('call_recordings')
      .select('match_id, user_id, egress_id, file_path')
      .eq('match_id', matchId)
      .eq('user_id', userId)
      .maybeSingle<Recording>();

    // ---------- discard ----------
    if (action === 'discard') {
      if (rec) await removeRecording(admin, egress, rec);
      return json({ ok: true });
    }

    const { data: premium } = await admin.rpc('is_premium', { p_user: userId });
    const limit = premium === true ? LIMITS.premium.feedback : LIMITS.free.feedback;
    const limitResponse = () =>
      json(
        {
          code: 'DAILY_LIMIT',
          premium: premium === true,
          error:
            premium === true
              ? "You've used today's feedback reports. Come back tomorrow!"
              : "You've used today's free feedback report. Get Premium for feedback after every call.",
        },
        429,
      );

    // ---------- start ----------
    if (action === 'start') {
      if (rec) return json({ ok: true }); // already recording

      // RLS: this only finds calls the user is part of.
      const { data: match } = await ctx.supabase
        .from('matches')
        .select('room_name, ended_at')
        .eq('id', matchId)
        .maybeSingle();
      if (!match || match.ended_at) return json({ error: 'This call has ended.' }, 410);

      // Don't record if they couldn't get feedback anyway.
      const today = new Date().toISOString().slice(0, 10);
      const { data: usage } = await admin
        .from('ai_usage')
        .select('feedbacks')
        .eq('user_id', userId)
        .eq('day', today)
        .maybeSingle();
      if ((usage?.feedbacks ?? 0) >= limit) return limitResponse();

      // Only the caller's own microphone can be recorded.
      const trackSid = typeof body?.trackSid === 'string' ? body.trackSid : '';
      const rooms = new RoomServiceClient(cfg.lkHost, cfg.lkKey, cfg.lkSecret);
      const me = await rooms.getParticipant(match.room_name, userId).catch(() => null);
      const ownAudio = me?.tracks.some((t) => t.sid === trackSid && t.type === TrackType.AUDIO);
      if (!ownAudio) return json({ error: 'Could not find your microphone in this call.' }, 400);

      // Remove anything left over from earlier calls (e.g. the app was closed before feedback).
      const { data: old } = await admin
        .from('call_recordings')
        .select('match_id, user_id, egress_id, file_path')
        .eq('user_id', userId);
      for (const r of (old ?? []) as Recording[]) await removeRecording(admin, egress, r);

      const filePath = `${userId}/${matchId}.ogg`;
      const output = new DirectFileOutput({
        filepath: filePath,
        output: {
          case: 's3',
          value: new S3Upload({
            accessKey: cfg.s3Key,
            secret: cfg.s3Secret,
            region: cfg.s3Region,
            endpoint: cfg.s3Endpoint,
            bucket: BUCKET,
            forcePathStyle: true,
          }),
        },
      });
      try {
        const info = await egress.startTrackEgress(match.room_name, output, trackSid);
        const { error } = await admin
          .from('call_recordings')
          .insert({ match_id: matchId, user_id: userId, egress_id: info.egressId, file_path: filePath });
        if (error) {
          await stopRecording(egress, info.egressId);
          throw new Error(error.message);
        }
      } catch (e) {
        console.error('Could not start recording', e);
        return json({ error: 'Could not start AI feedback. Please try again.' }, 502);
      }
      return json({ ok: true });
    }

    // ---------- finish ----------
    if (!rec) return json({ error: 'AI feedback was not turned on for this call.' }, 404);
    try {
      if (!(await waitForFile(egress, rec.egress_id))) {
        return json({ error: 'The recording did not work this time. Sorry!' }, 502);
      }
      const { data: audio, error: downloadError } = await admin.storage.from(BUCKET).download(rec.file_path);
      if (downloadError || !audio) return json({ error: 'The recording could not be found.' }, 404);

      const transcript = await transcribe(cfg.deepgram, audio);
      if (transcript.split(/\s+/).filter(Boolean).length < MIN_WORDS) {
        return json({ error: "We didn't hear enough of your voice to give feedback. Talk for at least a minute next time." }, 400);
      }

      const { data: allowed } = await admin.rpc('use_ai_quota', { p_user: userId, p_kind: 'feedback', p_limit: limit });
      if (!allowed) return limitResponse();

      const { data: profile } = await admin.from('profiles').select('level').eq('id', userId).maybeSingle();
      const client = new Anthropic({ apiKey: cfg.anthropic });
      const response = await client.beta.messages.create({
        model: MODEL,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        max_tokens: 4000,
        output_config: { effort: 'medium', format: { type: 'json_schema', schema: FEEDBACK_SCHEMA } },
        system: feedbackSystem(profile?.level ?? 'intermediate', 'call'),
        messages: [{ role: 'user', content: `What the learner said:\n${transcript.slice(0, MAX_TRANSCRIPT)}` }],
      });
      if (response.stop_reason === 'refusal') {
        return json({ error: 'Feedback is not available for this call.' }, 422);
      }
      return json({ feedback: JSON.parse(textOf(response)) });
    } catch (e) {
      console.error('call feedback failed', e);
      return json({ error: 'Something went wrong making your feedback. Please try again later.' }, 500);
    } finally {
      // The audio is never kept after this request, whatever happened.
      await removeRecording(admin, egress, rec);
    }
  }),
};

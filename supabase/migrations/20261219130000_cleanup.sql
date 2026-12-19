-- Automatic cleanup of old chats and leftovers, for privacy and to keep the database small.
-- Runs every night at 02:30 UTC (08:00 India time) with pg_cron.
--
-- Rules:
--   * Messages between friends: deleted after 90 days.
--   * Messages between people who are no longer friends (removed or blocked): deleted after 30 days.
--   * Kept while a report between the two people is still open, so an admin can check it
--     (at most 180 days).
--   * Friend requests nobody answered: removed after 30 days. Declined requests: removed after 30 days
--     (the "can't ask again for 30 days" rule has ended by then anyway).
--   * Searches left in the partner queue for over an hour (app closed while searching).

create or replace function public.cleanup_old_data()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_messages int;
  v_requests int;
  v_queue int;
begin
  with doomed as (
    select m.id
    from public.messages m
    where m.created_at < now() - interval '30 days'
      and (
        m.created_at < now() - interval '180 days'
        or (
          -- an open report between these two people keeps the messages
          not exists (
            select 1 from public.reports r
            where r.reviewed_at is null
              and ((r.reporter_id = m.sender_id and r.reported_id = m.recipient_id)
                or (r.reporter_id = m.recipient_id and r.reported_id = m.sender_id))
          )
          and (
            m.created_at < now() - interval '90 days'
            or not exists (
              select 1 from public.friendships f
              where f.user_a = least(m.sender_id, m.recipient_id)
                and f.user_b = greatest(m.sender_id, m.recipient_id)
                and f.status = 'accepted'
            )
          )
        )
      )
    limit 50000 -- keep each night's run short; the rest goes the next night
  )
  delete from public.messages m using doomed d where m.id = d.id;
  get diagnostics v_messages = row_count;

  delete from public.friendships f
  where (f.status = 'pending' and f.created_at < now() - interval '30 days')
     or (f.status = 'declined' and coalesce(f.responded_at, f.created_at) < now() - interval '30 days');
  get diagnostics v_requests = row_count;

  delete from public.match_queue q
  where q.last_seen < now() - interval '1 hour';
  get diagnostics v_queue = row_count;

  return jsonb_build_object('messages', v_messages, 'friend_requests', v_requests, 'queue', v_queue);
end;
$$;

revoke execute on function public.cleanup_old_data() from public, anon, authenticated;

-- (Re)schedule the nightly job.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'speakmate-nightly-cleanup') then
    perform cron.unschedule('speakmate-nightly-cleanup');
  end if;
end $$;
select cron.schedule('speakmate-nightly-cleanup', '30 2 * * *', $$select public.cleanup_old_data()$$);

-- Leagues (Bronze, Silver, Gold, Diamond), anti XP farming, and the Sunday weekly recap push.
--
-- Week = Monday 00:00 UTC to Sunday 23:59 UTC (Monday 5:30 AM in India).
-- At the end of each week, in every league: the top 5 (with XP) move up; the bottom 5, and anyone
-- who didn't practise, move down one league.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- =====================================================================
-- Weekly XP with an anti-farming cap
-- =====================================================================

-- Leaderboard XP per person for the week starting p_week_start. XP per call is the same as
-- get_my_stats (1 per minute up to 30, +5 for 2+ minutes), but calls with the SAME partner count
-- for at most 35 XP a week (one full call), so two people can't farm XP by calling each other.
-- Minutes are the real talk time.
create or replace function public.weekly_xp(p_week_start timestamptz)
returns table (uid uuid, xp int, minutes int)
language sql
stable
security definer
set search_path = ''
as $$
  with calls as (
    select u.uid, u.partner,
           floor(least(extract(epoch from (m.ended_at - m.started_at)) / 60, 30))::int as mins
    from public.matches m
    cross join lateral (values (m.user_a, m.user_b), (m.user_b, m.user_a)) as u(uid, partner)
    where m.started_at >= p_week_start
      and m.started_at < p_week_start + interval '7 days'
      and m.ended_at > m.started_at
  ),
  per_partner as (
    select c.uid,
           least(sum(c.mins + case when c.mins >= 2 then 5 else 0 end), 35)::int as xp,
           sum(c.mins)::int as minutes
    from calls c
    group by c.uid, c.partner
  )
  select p.uid, sum(p.xp)::int, sum(p.minutes)::int
  from per_partner p
  group by p.uid;
$$;

create or replace function public.current_week_start()
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select date_trunc('week', now() at time zone 'UTC') at time zone 'UTC';
$$;

-- =====================================================================
-- Leagues
-- =====================================================================

alter table public.profiles
  add column if not exists league smallint not null default 0 check (league between 0 and 3),
  add column if not exists weekly_recap boolean not null default true;

create or replace function public.league_name(p_tier int)
returns text
language sql
immutable
set search_path = ''
as $$
  select (array['Bronze', 'Silver', 'Gold', 'Diamond'])[p_tier + 1];
$$;

-- Weeks that have been closed (so each week is processed exactly once).
create table if not exists public.league_weeks (
  week_start timestamptz primary key,
  closed_at timestamptz not null default now()
);
alter table public.league_weeks enable row level security;

-- What happened to each person when a week closed.
create table if not exists public.league_results (
  user_id uuid not null references auth.users (id) on delete cascade,
  week_start timestamptz not null,
  old_tier smallint not null,
  new_tier smallint not null,
  rank int not null,
  xp int not null,
  primary key (user_id, week_start)
);
alter table public.league_results enable row level security;
drop policy if exists "Read own league results" on public.league_results;
create policy "Read own league results" on public.league_results
  for select to authenticated using (user_id = (select auth.uid()));

-- Everyone's rank inside their own league for a week. Suspended people are left out.
create or replace function public.league_ranks(p_week_start timestamptz)
returns table (uid uuid, tier int, xp int, minutes int, rank int, members int)
language sql
stable
security definer
set search_path = ''
as $$
  with people as (
    select p.id, p.league::int as tier, coalesce(w.xp, 0) as xp, coalesce(w.minutes, 0) as minutes
    from public.profiles p
    left join public.weekly_xp(p_week_start) w on w.uid = p.id
    where p.terms_accepted_at is not null
      and not exists (select 1 from public.suspensions s where s.user_id = p.id and s.suspended_until > now())
  )
  select pe.id, pe.tier, pe.xp, pe.minutes,
         (row_number() over (partition by pe.tier order by pe.xp desc, pe.minutes desc, pe.id))::int,
         (count(*) over (partition by pe.tier))::int
  from people pe;
$$;

-- Moves people between leagues for a finished week. Safe to call more than once.
create or replace function public.close_league_week(p_week_start timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_week_start >= public.current_week_start() then
    return; -- that week isn't over yet
  end if;
  perform pg_advisory_xact_lock(hashtext('speakmate-close-league-week'));
  if exists (select 1 from public.league_weeks w where w.week_start = p_week_start) then
    return;
  end if;

  with moves as (
    select r.uid, r.tier as old_tier, r.rank, r.xp,
           case
             when r.tier < 3 and r.rank <= 5 and r.xp > 0 then r.tier + 1
             when r.tier > 0 and (r.xp = 0 or r.rank > greatest(5, r.members - 5)) then r.tier - 1
             else r.tier
           end as new_tier
    from public.league_ranks(p_week_start) r
  ),
  saved as (
    insert into public.league_results (user_id, week_start, old_tier, new_tier, rank, xp)
    select m.uid, p_week_start, m.old_tier, m.new_tier, m.rank, m.xp
    from moves m
    where m.xp > 0 or m.new_tier <> m.old_tier
    on conflict do nothing
  )
  update public.profiles p
  set league = m.new_tier
  from moves m
  where p.id = m.uid and m.new_tier <> m.old_tier;

  insert into public.league_weeks (week_start) values (p_week_start);
end;
$$;

-- Closes last week if the scheduled job hasn't yet (a safety net).
create or replace function public.ensure_league_week()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  last_week timestamptz := public.current_week_start() - interval '7 days';
begin
  if not exists (select 1 from public.league_weeks w where w.week_start = last_week) then
    perform public.close_league_week(last_week);
  end if;
end;
$$;

-- My league, and what happened last week (for the "You moved up!" message).
create or replace function public.my_league()
returns table (tier int, members int, last_old_tier int, last_new_tier int, last_rank int, last_week timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Not signed in'; end if;
  perform public.ensure_league_week();
  return query
  select p.league::int,
         (select count(*)::int from public.profiles x where x.league = p.league and x.terms_accepted_at is not null),
         r.old_tier::int, r.new_tier::int, r.rank, r.week_start
  from public.profiles p
  left join public.league_results r
    on r.user_id = me and r.week_start = public.current_week_start() - interval '7 days'
  where p.id = me;
end;
$$;

-- =====================================================================
-- Leaderboard: my league, my level, or my friends (XP with the anti-farming cap)
-- =====================================================================

drop function if exists public.weekly_leaderboard(text);
create function public.weekly_leaderboard(p_scope text default 'league')
returns table (rank int, display_name text, xp int, minutes int, is_me boolean, zone text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  me uuid := auth.uid();
  my_level text;
  my_tier int;
  week timestamptz := public.current_week_start();
begin
  if me is null then raise exception 'Not signed in'; end if;
  perform public.ensure_league_week();
  select p.level, p.league into my_level, my_tier from public.profiles p where p.id = me;

  if p_scope = 'league' then
    -- Real league ranks (hidden people still count), so the move up / down zones are accurate.
    return query
    select r.rank, p.display_name, r.xp, r.minutes, r.uid = me,
           case
             when r.tier < 3 and r.rank <= 5 and r.xp > 0 then 'up'
             when r.tier > 0 and (r.xp = 0 or r.rank > greatest(5, r.members - 5)) then 'down'
           end
    from public.league_ranks(week) r
    join public.profiles p on p.id = r.uid
    where r.tier = my_tier
      and (r.uid = me or (p.show_on_leaderboard and r.xp > 0 and not public.is_blocked_pair(me, r.uid)))
      and (r.rank <= 20 or r.uid = me)
    order by r.rank;
    return;
  end if;

  return query
  with people as (
    select p.id, p.display_name
    from public.profiles p
    where (p.id = me or p.show_on_leaderboard)
      and case when p_scope = 'friends'
               then p.id = me or public.are_friends(me, p.id)
               else p.level = my_level end
      and not exists (select 1 from public.suspensions s where s.user_id = p.id and s.suspended_until > now())
      and (p.id = me or not public.is_blocked_pair(me, p.id))
  ),
  ranked as (
    select (row_number() over (order by coalesce(w.xp, 0) desc, coalesce(w.minutes, 0) desc, pe.id))::int as rk,
           pe.id, pe.display_name, coalesce(w.xp, 0) as xp, coalesce(w.minutes, 0) as minutes
    from people pe
    left join public.weekly_xp(week) w on w.uid = pe.id
    where coalesce(w.xp, 0) > 0 or pe.id = me
  )
  select r.rk, r.display_name, r.xp, r.minutes, r.id = me, null::text
  from ranked r
  where r.rk <= 20 or r.id = me
  order by r.rk;
end;
$$;

-- =====================================================================
-- Badges: add the best league reached
-- =====================================================================

drop function if exists public.badge_counts();
create function public.badge_counts()
returns table (friends int, saved_phrases int, reviews int, review_days int, ai_feedbacks int, best_league int)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select count(*)::int from public.friendships f
      where f.status = 'accepted' and (select auth.uid()) in (f.user_a, f.user_b)),
    (select count(*)::int from public.saved_phrases s where s.user_id = (select auth.uid())),
    (select coalesce(sum(s.reviews), 0)::int from public.saved_phrases s where s.user_id = (select auth.uid())),
    (select count(*)::int from public.review_days d where d.user_id = (select auth.uid())),
    (select coalesce(sum(a.feedbacks), 0)::int from public.ai_usage a where a.user_id = (select auth.uid())),
    greatest(
      (select p.league::int from public.profiles p where p.id = (select auth.uid())),
      (select coalesce(max(r.new_tier), 0)::int from public.league_results r where r.user_id = (select auth.uid()))
    );
$$;

-- =====================================================================
-- Sunday recap push: "You talked 42 min this week and you're #4 in Silver league 🔥"
-- =====================================================================

create or replace function public.send_weekly_recaps()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  batch jsonb;
  sent int := 0;
begin
  for batch in
    with ranks as (
      select * from public.league_ranks(public.current_week_start())
    ),
    msgs as (
      select jsonb_build_object(
        'to', t.token,
        'title', '📊 Your week on SpeakMate',
        'body', case
          when r.minutes > 0 then
            format('You talked %s min this week and you''re #%s in %s league 🔥 ', r.minutes, r.rank, public.league_name(r.tier))
            || case
                 when r.tier = 3 and r.rank <= 5 then 'Top of the Diamond league!'
                 when r.rank <= 5 and r.tier < 3 then 'You''re moving up tonight. Keep going!'
                 else 'One more call today could move you up!'
               end
          when r.tier > 0 then
            format('No calls this week yet. A 5-minute call today keeps your %s league spot!', public.league_name(r.tier))
          else 'No calls this week yet. A 5-minute call today is the best way to improve your English 💬'
        end,
        'data', jsonb_build_object('url', '/achievements'),
        'channelId', 'reminders',
        'sound', 'default'
      ) as msg,
      (row_number() over () - 1) / 100 as chunk
      from public.push_tokens t
      join public.profiles p on p.id = t.user_id
      join ranks r on r.uid = p.id
      where p.weekly_recap
        and p.last_seen_at > now() - interval '30 days'
    )
    select jsonb_agg(m.msg) from msgs m group by m.chunk
  loop
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := batch,
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
    );
    sent := sent + jsonb_array_length(batch);
  end loop;
  return sent;
end;
$$;

-- =====================================================================
-- Scheduled jobs (UTC)
-- =====================================================================

-- Sunday 13:30 UTC = 7 PM in India.
select cron.schedule('speakmate-weekly-recap', '30 13 * * 0', $$select public.send_weekly_recaps()$$);
-- Monday 00:05 UTC: close last week's leagues.
select cron.schedule('speakmate-close-league-week', '5 0 * * 1', $$select public.ensure_league_week()$$);

-- =====================================================================
-- Permissions
-- =====================================================================

revoke execute on function public.weekly_xp(timestamptz) from public, anon, authenticated;
revoke execute on function public.league_ranks(timestamptz) from public, anon, authenticated;
revoke execute on function public.close_league_week(timestamptz) from public, anon, authenticated;
revoke execute on function public.ensure_league_week() from public, anon, authenticated;
revoke execute on function public.send_weekly_recaps() from public, anon, authenticated;
revoke execute on function public.my_league() from public, anon;
revoke execute on function public.weekly_leaderboard(text) from public, anon;
revoke execute on function public.badge_counts() from public, anon;
grant execute on function public.my_league() to authenticated;
grant execute on function public.weekly_leaderboard(text) to authenticated;
grant execute on function public.badge_counts() to authenticated;

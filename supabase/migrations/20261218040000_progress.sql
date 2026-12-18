-- Call timing, partner ratings, XP and streaks.
-- Run this once in Supabase: Dashboard > SQL Editor > New query > paste > Run.
--
-- A call counts once both people were connected: the app calls start_match() when the partner
-- joins, and end_match() (existing) when the call ends. Talk time = ended_at - started_at.
-- XP per call: 1 per full minute (max 30) + 5 bonus for calls of 2+ minutes.
-- Streak: consecutive days (user's timezone) with at least one call of 2+ minutes.

alter table public.matches add column if not exists started_at timestamptz;

create or replace function public.start_match(p_match_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.matches m
  set started_at = coalesce(m.started_at, now())
  where m.id = p_match_id
    and m.ended_at is null
    and (select auth.uid()) in (m.user_a, m.user_b);
$$;

-- Ratings: one thumbs up/down per person per call, only for calls that really started.
create table if not exists public.ratings (
  match_id uuid not null references public.matches (id) on delete cascade,
  rater_id uuid not null references public.profiles (id) on delete cascade,
  rated_id uuid not null references public.profiles (id) on delete cascade,
  positive boolean not null,
  created_at timestamptz not null default now(),
  primary key (match_id, rater_id)
);
create index if not exists ratings_rated_idx on public.ratings (rated_id, created_at);
alter table public.ratings enable row level security;

create or replace function public.rate_partner(p_match_id uuid, p_positive boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  other uuid := public.match_partner(p_match_id);
begin
  if other is null then
    raise exception 'Match not found';
  end if;
  if not exists (select 1 from public.matches m where m.id = p_match_id and m.started_at is not null) then
    raise exception 'Call did not start';
  end if;
  insert into public.ratings (match_id, rater_id, rated_id, positive)
  values (p_match_id, auth.uid(), other, p_positive)
  on conflict (match_id, rater_id) do update set positive = excluded.positive, created_at = now();
end;
$$;

-- Low-rated: 5+ ratings in the last 30 days and more than half of them thumbs down.
create or replace function public.is_low_rated(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select count(*) >= 5 and avg(case when r.positive then 0 else 1 end) > 0.5
     from public.ratings r
     where r.rated_id = p_user_id and r.created_at > now() - interval '30 days'),
    false);
$$;

-- Your progress: talk time, XP, streaks. p_tz is your timezone, e.g. 'Asia/Kolkata'.
create or replace function public.get_my_stats(p_tz text default 'UTC')
returns table (
  total_calls int,
  total_minutes int,
  xp int,
  current_streak int,
  best_streak int,
  talked_today boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  tz text := case when exists (select 1 from pg_catalog.pg_timezone_names n where n.name = p_tz)
                  then p_tz else 'UTC' end;
  today date := (now() at time zone tz)::date;
begin
  return query
  with calls as (
    select
      m.started_at,
      floor(least(extract(epoch from (m.ended_at - m.started_at)) / 60, 30))::int as minutes
    from public.matches m
    where (select auth.uid()) in (m.user_a, m.user_b)
      and m.started_at is not null
      and m.ended_at > m.started_at
  ),
  days as (
    select distinct (c.started_at at time zone tz)::date as d
    from calls c
    where c.minutes >= 2
  ),
  islands as (
    select d, d - (row_number() over (order by d))::int as grp from days
  ),
  runs as (
    select min(d) as first_day, max(d) as last_day, count(*)::int as len from islands group by grp
  )
  select
    (select count(*)::int from calls where calls.minutes >= 1),
    (select coalesce(sum(calls.minutes), 0)::int from calls),
    (select coalesce(sum(calls.minutes + case when calls.minutes >= 2 then 5 else 0 end), 0)::int from calls),
    coalesce((select r.len from runs r where r.last_day >= today - 1 order by r.last_day desc limit 1), 0),
    coalesce((select max(r.len) from runs r), 0),
    exists (select 1 from days where days.d = today);
end;
$$;

-- Matching again: low-rated users are matched after everyone else (still matched, just later).
create or replace function public.find_match()
returns table (match_id uuid, room_name text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  me uuid := auth.uid();
  my_level text;
  my_match uuid;
  partner uuid;
  new_match_id uuid;
  new_room text;
  v_until timestamptz;
begin
  if me is null then
    raise exception 'Not signed in';
  end if;

  select s.suspended_until into v_until
  from public.suspensions s
  where s.user_id = me and s.suspended_until > now();
  if v_until is not null then
    delete from public.match_queue q where q.user_id = me;
    raise exception 'ACCOUNT_SUSPENDED until %', to_char(v_until at time zone 'UTC', 'YYYY-MM-DD');
  end if;

  select p.level into my_level from public.profiles p where p.id = me;
  if my_level is null then
    raise exception 'Profile not set up';
  end if;

  insert into public.match_queue as q (user_id, level)
  values (me, my_level)
  on conflict (user_id) do update set last_seen = now(), level = excluded.level
  returning q.match_id into my_match;

  if my_match is not null then
    delete from public.match_queue q where q.user_id = me;
    return query select m.id, m.room_name from public.matches m where m.id = my_match;
    return;
  end if;

  select q.user_id into partner
  from public.match_queue q
  where q.user_id <> me
    and q.level = my_level
    and q.match_id is null
    and q.last_seen > now() - interval '10 seconds'
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = me and b.blocked_id = q.user_id)
         or (b.blocker_id = q.user_id and b.blocked_id = me)
    )
    and not exists (
      select 1 from public.suspensions s
      where s.user_id = q.user_id and s.suspended_until > now()
    )
  order by public.is_low_rated(q.user_id), q.created_at
  limit 1
  for update skip locked;

  if partner is null then
    return;
  end if;

  new_room := 'match_' || replace(gen_random_uuid()::text, '-', '');
  insert into public.matches as m (room_name, user_a, user_b, level)
  values (new_room, me, partner, my_level)
  returning m.id into new_match_id;

  update public.match_queue q set match_id = new_match_id where q.user_id = partner;
  delete from public.match_queue q where q.user_id = me;

  return query select new_match_id, new_room;
end;
$$;

revoke execute on function public.start_match(uuid) from public, anon;
revoke execute on function public.rate_partner(uuid, boolean) from public, anon;
revoke execute on function public.is_low_rated(uuid) from public, anon, authenticated;
revoke execute on function public.get_my_stats(text) from public, anon;
revoke execute on function public.find_match() from public, anon;
grant execute on function public.start_match(uuid) to authenticated;
grant execute on function public.rate_partner(uuid, boolean) to authenticated;
grant execute on function public.get_my_stats(text) to authenticated;
grant execute on function public.find_match() to authenticated;

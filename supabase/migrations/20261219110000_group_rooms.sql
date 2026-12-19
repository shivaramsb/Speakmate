-- Group rooms ("English club"): 3-5 people at the same level talk together.
--
-- Rooms
--   * The host gives the room a name (their own, or a suggested topic) and an optional description.
--     Names are checked: no links, phone numbers, emails, social handles, or dating/sexual words.
--   * Public (anyone at your level) or Friends only (the host's friends). The host can lock it.
--   * Up to 5 people, same level only.
-- Safety
--   * Same rules as 1:1 calls: never with someone you blocked (or who blocked you), no suspended users;
--     women-only users only see women-only rooms, and only trusted women can join those.
--   * Starting a room needs an account at least 1 day old (or a finished call) and good ratings.
--   * Host can mute someone's mic or remove them (removed people can't come back to that room).
--   * Reporting someone also blocks them; 2 reports in a room remove them automatically.
--   * Reporting a room (e.g. a bad name): 2 reports hide it, and the host gets a report.
-- Presence: the app checks in every 20 s; silent for 60 s = gone.
-- Practice time in rooms counts for XP, streaks and leagues (max 35 leaderboard XP per room per week).

create table if not exists public.group_rooms (
  id uuid primary key default gen_random_uuid(),
  room_name text not null unique,
  level text not null,
  name text not null check (char_length(name) between 3 and 60),
  description text check (char_length(description) <= 200),
  visibility text not null default 'public' check (visibility in ('public', 'friends')),
  locked boolean not null default false,
  hidden boolean not null default false, -- hidden after reports
  host_id uuid references auth.users (id) on delete set null,
  women_only boolean not null default false,
  friends_notified boolean not null default false,
  created_at timestamptz not null default now(),
  ended_at timestamptz
);
-- Upgrade an earlier draft of this table (it had a "topic" column instead of name/description).
alter table public.group_rooms add column if not exists name text;
alter table public.group_rooms add column if not exists description text check (char_length(description) <= 200);
alter table public.group_rooms add column if not exists visibility text not null default 'public' check (visibility in ('public', 'friends'));
alter table public.group_rooms add column if not exists locked boolean not null default false;
alter table public.group_rooms add column if not exists hidden boolean not null default false;
alter table public.group_rooms add column if not exists friends_notified boolean not null default false;
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'group_rooms' and column_name = 'topic') then
    update public.group_rooms set name = left(coalesce(nullif(trim(topic), ''), 'English club'), 60) where name is null;
    alter table public.group_rooms drop column topic;
  end if;
  update public.group_rooms set name = 'English club' where name is null or char_length(name) < 3;
  alter table public.group_rooms alter column name set not null;
  if not exists (select 1 from pg_constraint where conname = 'group_rooms_name_len') then
    alter table public.group_rooms add constraint group_rooms_name_len check (char_length(name) between 3 and 60);
  end if;
end $$;
-- Functions from that earlier draft whose signature or return type changed.
drop function if exists public.list_group_rooms();
drop function if exists public.create_group_room(text);
drop function if exists public.group_room_info(uuid);
drop function if exists public.join_group_room(uuid);
create index if not exists group_rooms_open_idx on public.group_rooms (level, created_at) where ended_at is null;
alter table public.group_rooms enable row level security;

create table if not exists public.group_members (
  room_id uuid not null references public.group_rooms (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  left_at timestamptz,
  removed boolean not null default false,
  primary key (room_id, user_id)
);
create index if not exists group_members_user_idx on public.group_members (user_id, joined_at);
alter table public.group_members enable row level security;

create table if not exists public.group_room_reports (
  room_id uuid not null references public.group_rooms (id) on delete cascade,
  reporter_id uuid not null references auth.users (id) on delete cascade,
  reason text not null,
  created_at timestamptz not null default now(),
  primary key (room_id, reporter_id)
);
alter table public.group_room_reports enable row level security;
-- No policies on these tables: everything goes through the functions below.

alter table public.reports add column if not exists group_room_id uuid references public.group_rooms (id) on delete set null;

-- =====================================================================
-- Helpers
-- =====================================================================

-- Null if a room name/description is fine, otherwise why not.
create or replace function public.group_text_problem(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_text is null or p_text = '' then null
    when p_text ~* '(https?://|www\.|\.(com|in|net|org|me|ly|io)\M)' then 'NAME_LINK'
    when p_text ~* '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}' or p_text ~ '(^|\s)@[A-Za-z0-9_.]{3,}' then 'NAME_CONTACT'
    when p_text ~ '(\d[\s.-]?){7,}' then 'NAME_CONTACT'
    when p_text ~* '\m(whatsapp|whats app|telegram|snapchat|insta|instagram|facebook|contact me|dm me|call me|my number)\M' then 'NAME_CONTACT'
    when p_text ~* '\m(sex|sexy|nude|nudes|porn|horny|hot girls?|hookup|dating|date me|gf|bf|girlfriend|boyfriend|single girls?|boobs|fuck|fucking|shit|bitch|dick|pussy|bastard|slut|whore)\M' then 'NAME_NOT_ALLOWED'
  end;
$$;

-- Someone counts as in the room while their app keeps checking in.
create or replace function public.group_member_active(p_left timestamptz, p_seen timestamptz, p_removed boolean)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_left is null and not p_removed and p_seen > now() - interval '60 seconds';
$$;

-- Can p_user join this room? Null if yes, otherwise the reason.
create or replace function public.group_join_problem(p_room uuid, p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when r.id is null or r.ended_at is not null or r.hidden then 'ROOM_CLOSED'
    when exists (select 1 from public.suspensions s where s.user_id = p_user and s.suspended_until > now()) then 'ACCOUNT_SUSPENDED'
    when exists (select 1 from public.group_members g where g.room_id = r.id and g.user_id = p_user and g.removed) then 'ROOM_REMOVED'
    when r.level <> me.level then 'ROOM_OTHER_LEVEL'
    when r.women_only and not public.trusted_woman(p_user) then 'ROOM_WOMEN_ONLY'
    when me.women_only and not r.women_only then 'ROOM_NOT_WOMEN_ONLY'
    when r.visibility = 'friends' and r.host_id is distinct from p_user
         and not public.are_friends(r.host_id, p_user) then 'ROOM_FRIENDS_ONLY'
    when r.locked and not exists (select 1 from public.group_members g where g.room_id = r.id and g.user_id = p_user) then 'ROOM_LOCKED'
    when exists (
      select 1 from public.group_members g
      where g.room_id = r.id and g.user_id <> p_user
        and public.group_member_active(g.left_at, g.last_seen, g.removed)
        and public.is_blocked_pair(p_user, g.user_id)
    ) then 'ROOM_BLOCKED'
    when (select count(*) from public.group_members g
          where g.room_id = r.id and g.user_id <> p_user
            and public.group_member_active(g.left_at, g.last_seen, g.removed)) >= 5 then 'ROOM_FULL'
  end
  from public.profiles me
  left join public.group_rooms r on r.id = p_room
  where me.id = p_user;
$$;

-- After someone leaves: hand over the host role, or close the room if it's empty.
create or replace function public.group_fix_room(p_room uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  next_host uuid;
begin
  select g.user_id into next_host
  from public.group_members g
  where g.room_id = p_room and public.group_member_active(g.left_at, g.last_seen, g.removed)
  order by (g.user_id = (select r.host_id from public.group_rooms r where r.id = p_room)) desc, g.joined_at
  limit 1;

  if next_host is null then
    update public.group_rooms r set ended_at = now() where r.id = p_room and r.ended_at is null;
  else
    update public.group_rooms r set host_id = next_host where r.id = p_room and r.host_id is distinct from next_host;
  end if;
end;
$$;

-- You can only be in one room at a time.
create or replace function public.group_leave_others(p_user uuid, p_keep uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  rid uuid;
begin
  for rid in
    update public.group_members g set left_at = now()
    where g.user_id = p_user and g.left_at is null and g.room_id is distinct from p_keep
    returning g.room_id
  loop
    perform public.group_fix_room(rid);
  end loop;
end;
$$;

-- =====================================================================
-- Rooms
-- =====================================================================

create or replace function public.list_group_rooms()
returns table (room_id uuid, name text, description text, visibility text, host_name text,
               members int, names text[], women_only boolean, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Not signed in'; end if;
  return query
  select r.id, r.name, r.description, r.visibility, h.display_name, count(g.user_id)::int,
         array_agg(p.display_name order by g.joined_at), r.women_only, r.created_at
  from public.group_rooms r
  join public.group_members g on g.room_id = r.id and public.group_member_active(g.left_at, g.last_seen, g.removed)
  join public.profiles p on p.id = g.user_id
  left join public.profiles h on h.id = r.host_id
  where r.ended_at is null
    and not r.hidden
    and not r.locked
    and r.created_at > now() - interval '6 hours'
    and public.group_join_problem(r.id, me) is null
    and not exists (select 1 from public.group_members x where x.room_id = r.id and x.user_id = me and x.left_at is null)
    and not exists (select 1 from public.group_room_reports rr where rr.room_id = r.id and rr.reporter_id = me)
  group by r.id, h.display_name
  order by (r.visibility = 'friends') desc, count(g.user_id) desc, r.created_at
  limit 30;
end;
$$;

create or replace function public.create_group_room(p_name text, p_description text default null, p_visibility text default 'public')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_name text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_desc text := nullif(regexp_replace(trim(coalesce(p_description, '')), '\s+', ' ', 'g'), '');
  my_level text;
  my_name text;
  my_women_only boolean;
  new_id uuid;
  problem text;
  f record;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if exists (select 1 from public.suspensions s where s.user_id = me and s.suspended_until > now()) then
    raise exception 'ACCOUNT_SUSPENDED';
  end if;
  -- Brand-new accounts must finish one call (or wait a day) before starting rooms.
  if (select p.created_at from public.profiles p where p.id = me) > now() - interval '1 day'
     and not exists (select 1 from public.matches m
                     where me in (m.user_a, m.user_b) and m.started_at is not null
                       and m.ended_at > m.started_at + interval '1 minute') then
    raise exception 'ROOM_NEW_ACCOUNT';
  end if;
  if public.is_low_rated(me) then raise exception 'ROOM_LOW_RATED'; end if;
  if (select count(*) from public.group_rooms r where r.host_id = me and r.created_at > now() - interval '1 hour') >= 5 then
    raise exception 'ROOM_TOO_MANY';
  end if;
  if char_length(v_name) < 3 or char_length(v_name) > 60 then raise exception 'NAME_LENGTH'; end if;
  problem := coalesce(public.group_text_problem(v_name), public.group_text_problem(v_desc));
  if problem is not null then raise exception '%', problem; end if;

  select p.level, p.display_name, p.women_only and public.trusted_woman(me)
  into my_level, my_name, my_women_only
  from public.profiles p where p.id = me;

  insert into public.group_rooms (room_name, level, name, description, visibility, host_id, women_only)
  values ('group_' || replace(gen_random_uuid()::text, '-', ''), my_level, v_name, left(v_desc, 200),
          case when p_visibility = 'friends' then 'friends' else 'public' end, me, coalesce(my_women_only, false))
  returning id into new_id;

  perform public.group_leave_others(me, new_id);
  insert into public.group_members (room_id, user_id) values (new_id, me);

  -- Tell my friends who can join (at most once an hour).
  if not exists (select 1 from public.group_rooms r
                 where r.host_id = me and r.friends_notified and r.created_at > now() - interval '1 hour') then
    update public.group_rooms r set friends_notified = true where r.id = new_id;
    for f in
      select case when fr.user_a = me then fr.user_b else fr.user_a end as friend
      from public.friendships fr
      where fr.status = 'accepted' and me in (fr.user_a, fr.user_b)
      limit 50
    loop
      if public.group_join_problem(new_id, f.friend) is null then
        perform public.push_to_user(f.friend, format('👨‍👩‍👧 %s started a room', my_name),
                                    format('“%s”. Join and practise together!', v_name), '/groups');
      end if;
    end loop;
  end if;
  return new_id;
end;
$$;

create or replace function public.join_group_room(p_room uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  problem text;
begin
  if me is null then raise exception 'Not signed in'; end if;
  perform 1 from public.group_rooms r where r.id = p_room for update; -- one joiner at a time: no 6th person
  problem := public.group_join_problem(p_room, me);
  if problem is not null then raise exception '%', problem; end if;

  perform public.group_leave_others(me, p_room);
  insert into public.group_members as g (room_id, user_id)
  values (p_room, me)
  on conflict (room_id, user_id) do update set left_at = null, last_seen = now(), joined_at = now();
end;
$$;

-- Called every 20 s from the room. Returns false if I'm no longer in it (removed or room closed).
create or replace function public.group_heartbeat(p_room uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.group_members g
  set last_seen = now()
  where g.room_id = p_room and g.user_id = auth.uid() and g.left_at is null and not g.removed
    and exists (select 1 from public.group_rooms r where r.id = p_room and not r.hidden);
  if not found then return false; end if;
  -- Tidy up people whose app went quiet (closed without leaving).
  update public.group_members g set left_at = g.last_seen
  where g.room_id = p_room and g.left_at is null and g.last_seen < now() - interval '60 seconds';
  perform public.group_fix_room(p_room);
  return true;
end;
$$;

create or replace function public.leave_group_room(p_room uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.group_members g set left_at = now()
  where g.room_id = p_room and g.user_id = auth.uid() and g.left_at is null;
  perform public.group_fix_room(p_room);
end;
$$;

create or replace function public.group_room_info(p_room uuid)
returns table (room_name text, name text, description text, visibility text, locked boolean, level text,
               host_id uuid, women_only boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not exists (
    select 1 from public.group_members g
    where g.room_id = p_room and g.user_id = auth.uid() and g.left_at is null and not g.removed
  ) then
    raise exception 'NOT_IN_ROOM';
  end if;
  return query
  select r.room_name, r.name, r.description, r.visibility, r.locked, r.level, r.host_id, r.women_only
  from public.group_rooms r where r.id = p_room;
end;
$$;

-- Host only: lock / unlock (locked rooms don't show in the list and nobody new can join).
create or replace function public.set_group_locked(p_room uuid, p_locked boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.group_rooms r set locked = p_locked where r.id = p_room and r.host_id = auth.uid();
  if not found then raise exception 'Only the host can do this'; end if;
end;
$$;

-- Host only. Returns the LiveKit room name (the server then mutes or disconnects the person).
create or replace function public.group_host_room(p_room uuid, p_user uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room text;
begin
  select r.room_name into v_room from public.group_rooms r where r.id = p_room and r.host_id = auth.uid();
  if v_room is null then raise exception 'Only the host can do this'; end if;
  if p_user = auth.uid() then raise exception 'Not on yourself'; end if;
  return v_room;
end;
$$;

create or replace function public.remove_group_member(p_room uuid, p_user uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room text := public.group_host_room(p_room, p_user);
begin
  update public.group_members g set removed = true, left_at = coalesce(g.left_at, now())
  where g.room_id = p_room and g.user_id = p_user;
  return v_room;
end;
$$;

-- =====================================================================
-- Reports and blocks
-- =====================================================================

-- Report a person who was in the room with me. Also blocks them. 2 reports in a room remove them.
-- Returns the LiveKit room name if they were removed, else null.
create or replace function public.report_group_member(p_room uuid, p_user uuid, p_reason text, p_details text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_room text;
begin
  if p_user = me or not exists (select 1 from public.group_members g where g.room_id = p_room and g.user_id = me)
     or not exists (select 1 from public.group_members g where g.room_id = p_room and g.user_id = p_user) then
    raise exception 'Person not found in this room';
  end if;

  if not exists (select 1 from public.reports r where r.reporter_id = me and r.reported_id = p_user and r.group_room_id = p_room) then
    insert into public.reports (reporter_id, reported_id, group_room_id, reason, details)
    values (me, p_user, p_room, p_reason, nullif(trim(p_details), ''));
  end if;
  insert into public.blocks (blocker_id, blocked_id) values (me, p_user) on conflict do nothing;

  -- Same automatic suspension as 1:1 calls: 3+ different reporters in 7 days.
  if (select count(distinct r.reporter_id) from public.reports r
      where r.reported_id = p_user and r.created_at > now() - interval '7 days') >= 3 then
    insert into public.suspensions (user_id, suspended_until, reason)
    values (p_user, now() + interval '7 days', 'Reported by 3 or more users')
    on conflict (user_id) do update
      set suspended_until = greatest(public.suspensions.suspended_until, excluded.suspended_until),
          reason = excluded.reason;
  end if;

  if (select count(distinct r.reporter_id) from public.reports r
      where r.reported_id = p_user and r.group_room_id = p_room) >= 2
     or exists (select 1 from public.suspensions s where s.user_id = p_user and s.suspended_until > now()) then
    update public.group_members g set removed = true, left_at = coalesce(g.left_at, now())
    where g.room_id = p_room and g.user_id = p_user;
    select r.room_name into v_room from public.group_rooms r where r.id = p_room;
    return v_room;
  end if;
  return null;
end;
$$;

-- Report a room itself (bad name, spam). Anyone who can see it. 2 reports hide it.
create or replace function public.report_group_room(p_room uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_host uuid;
begin
  select r.host_id into v_host from public.group_rooms r where r.id = p_room;
  if v_host is null or v_host = me then raise exception 'Room not found'; end if;

  insert into public.group_room_reports (room_id, reporter_id, reason)
  values (p_room, me, left(coalesce(p_reason, 'other'), 40))
  on conflict do nothing;
  if found then
    insert into public.reports (reporter_id, reported_id, group_room_id, reason, details)
    values (me, v_host, p_room,
            case when p_reason in ('abusive', 'sexual', 'hate', 'spam', 'underage', 'fake_profile') then p_reason else 'other' end,
            'Reported the room they started');
  end if;

  if (select count(*) from public.group_room_reports x where x.room_id = p_room) >= 2 then
    update public.group_rooms r set hidden = true where r.id = p_room;
  end if;
end;
$$;

create or replace function public.block_group_member(p_room uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user = auth.uid()
     or not exists (select 1 from public.group_members g where g.room_id = p_room and g.user_id = auth.uid())
     or not exists (select 1 from public.group_members g where g.room_id = p_room and g.user_id = p_user) then
    raise exception 'Person not found in this room';
  end if;
  insert into public.blocks (blocker_id, blocked_id) values (auth.uid(), p_user) on conflict do nothing;
end;
$$;

-- =====================================================================
-- XP, streaks and leagues include time in group rooms
-- =====================================================================

-- One row per practice session (1:1 call or time in a group room) for a user.
create or replace function public.practice_sessions(p_user uuid)
returns table (started_at timestamptz, minutes int)
language sql
stable
security definer
set search_path = ''
as $$
  select m.started_at, floor(least(extract(epoch from (m.ended_at - m.started_at)) / 60, 30))::int
  from public.matches m
  where p_user in (m.user_a, m.user_b) and m.started_at is not null and m.ended_at > m.started_at
  union all
  select g.joined_at, floor(least(extract(epoch from (coalesce(g.left_at, g.last_seen) - g.joined_at)) / 60, 30))::int
  from public.group_members g
  where g.user_id = p_user and coalesce(g.left_at, g.last_seen) > g.joined_at;
$$;

create or replace function public.get_my_stats(p_tz text default 'UTC')
returns table (total_calls int, total_minutes int, xp int, current_streak int, best_streak int, talked_today boolean)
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
    select s.started_at, s.minutes from public.practice_sessions((select auth.uid())) s
  ),
  days as (
    select distinct (c.started_at at time zone tz)::date as d from calls c where c.minutes >= 2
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

-- Weekly leaderboard XP: 1:1 calls (max 35 per partner) + group rooms (max 35 per room).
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
    union all
    select g.user_id, g.room_id,
           floor(least(extract(epoch from (coalesce(g.left_at, g.last_seen) - g.joined_at)) / 60, 30))::int
    from public.group_members g
    where g.joined_at >= p_week_start
      and g.joined_at < p_week_start + interval '7 days'
      and coalesce(g.left_at, g.last_seen) > g.joined_at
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

-- =====================================================================
-- Permissions
-- =====================================================================

revoke execute on function public.group_text_problem(text) from public, anon;
revoke execute on function public.group_member_active(timestamptz, timestamptz, boolean) from public, anon;
revoke execute on function public.group_join_problem(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.group_leave_others(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.group_fix_room(uuid) from public, anon, authenticated;
revoke execute on function public.group_host_room(uuid, uuid) from public, anon;
revoke execute on function public.practice_sessions(uuid) from public, anon, authenticated;
revoke execute on function public.list_group_rooms() from public, anon;
revoke execute on function public.create_group_room(text, text, text) from public, anon;
revoke execute on function public.join_group_room(uuid) from public, anon;
revoke execute on function public.group_heartbeat(uuid) from public, anon;
revoke execute on function public.leave_group_room(uuid) from public, anon;
revoke execute on function public.group_room_info(uuid) from public, anon;
revoke execute on function public.set_group_locked(uuid, boolean) from public, anon;
revoke execute on function public.remove_group_member(uuid, uuid) from public, anon;
revoke execute on function public.report_group_member(uuid, uuid, text, text) from public, anon;
revoke execute on function public.report_group_room(uuid, text) from public, anon;
revoke execute on function public.block_group_member(uuid, uuid) from public, anon;
grant execute on function public.group_text_problem(text) to authenticated;
grant execute on function public.group_member_active(timestamptz, timestamptz, boolean) to authenticated;
grant execute on function public.group_host_room(uuid, uuid) to authenticated;
grant execute on function public.list_group_rooms() to authenticated;
grant execute on function public.create_group_room(text, text, text) to authenticated;
grant execute on function public.join_group_room(uuid) to authenticated;
grant execute on function public.group_heartbeat(uuid) to authenticated;
grant execute on function public.leave_group_room(uuid) to authenticated;
grant execute on function public.group_room_info(uuid) to authenticated;
grant execute on function public.set_group_locked(uuid, boolean) to authenticated;
grant execute on function public.remove_group_member(uuid, uuid) to authenticated;
grant execute on function public.report_group_member(uuid, uuid, text, text) to authenticated;
grant execute on function public.report_group_room(uuid, text) to authenticated;
grant execute on function public.block_group_member(uuid, uuid) to authenticated;

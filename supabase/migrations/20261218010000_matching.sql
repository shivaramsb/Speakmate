-- Matching: a waiting line (match_queue) and the calls it creates (matches).
-- Run this once in Supabase: Dashboard > SQL Editor > New query > paste > Run.
--
-- How it works: a searching app calls find_match() every few seconds.
--   * The first call puts the user in the line (and each call refreshes last_seen).
--   * If another user at the same level is waiting, a match row is created for both.
--   * The waiting user's next call picks up that match.
-- Users who stop calling (app closed) are ignored after 10 seconds.

create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  room_name text not null unique,
  user_a uuid not null references public.profiles (id) on delete cascade,
  user_b uuid not null references public.profiles (id) on delete cascade,
  level text not null,
  created_at timestamptz not null default now(),
  ended_at timestamptz
);

create index if not exists matches_user_a_idx on public.matches (user_a);
create index if not exists matches_user_b_idx on public.matches (user_b);

alter table public.matches enable row level security;

create policy "Participants can read their matches"
  on public.matches for select to authenticated
  using ((select auth.uid()) in (user_a, user_b));

create table if not exists public.match_queue (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  level text not null,
  match_id uuid references public.matches (id) on delete set null,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);

create index if not exists match_queue_waiting_idx on public.match_queue (level, created_at)
  where match_id is null;

-- RLS on with no policies: apps cannot read or write the line directly, only through the functions below.
alter table public.match_queue enable row level security;

-- Join the line, or pick up a match. Returns one row (match_id, room_name) when matched, else no rows.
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
begin
  if me is null then
    raise exception 'Not signed in';
  end if;

  select p.level into my_level from public.profiles p where p.id = me;
  if my_level is null then
    raise exception 'Profile not set up';
  end if;

  -- Join or refresh our place in line. This also locks our row, so nobody else can match
  -- with us while we look for a partner (prevents double matches).
  insert into public.match_queue as q (user_id, level)
  values (me, my_level)
  on conflict (user_id) do update set last_seen = now(), level = excluded.level
  returning q.match_id into my_match;

  -- Someone already matched with us: leave the line and return the match.
  if my_match is not null then
    delete from public.match_queue q where q.user_id = me;
    return query select m.id, m.room_name from public.matches m where m.id = my_match;
    return;
  end if;

  -- Look for the longest-waiting, still-active user at the same level.
  select q.user_id into partner
  from public.match_queue q
  where q.user_id <> me
    and q.level = my_level
    and q.match_id is null
    and q.last_seen > now() - interval '10 seconds'
  order by q.created_at
  limit 1
  for update skip locked;

  if partner is null then
    return; -- keep waiting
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

-- Stop searching. If we had just been matched, end that match so the partner isn't left waiting.
create or replace function public.leave_queue()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  pending uuid;
begin
  delete from public.match_queue q where q.user_id = me returning q.match_id into pending;
  if pending is not null then
    update public.matches m set ended_at = coalesce(m.ended_at, now()) where m.id = pending;
  end if;
end;
$$;

-- Mark a call as finished (either participant can do it).
create or replace function public.end_match(p_match_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.matches m
  set ended_at = coalesce(m.ended_at, now())
  where m.id = p_match_id
    and (select auth.uid()) in (m.user_a, m.user_b);
end;
$$;

-- Only signed-in users may call these.
revoke execute on function public.find_match() from public, anon;
revoke execute on function public.leave_queue() from public, anon;
revoke execute on function public.end_match(uuid) from public, anon;
grant execute on function public.find_match() to authenticated;
grant execute on function public.leave_queue() to authenticated;
grant execute on function public.end_match(uuid) to authenticated;

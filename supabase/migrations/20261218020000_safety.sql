-- Safety: block, report, automatic suspension.
-- Run this once in Supabase: Dashboard > SQL Editor > New query > paste > Run.
--
-- Apps never touch these tables directly (RLS on, no policies). They use the functions below,
-- which work out the other person from a match the caller was really part of, so nobody can
-- report or block a random user id.
-- Review reports in Dashboard > Table Editor > reports.

create table if not exists public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index if not exists blocks_blocked_idx on public.blocks (blocked_id);
alter table public.blocks enable row level security;

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  reported_id uuid not null references public.profiles (id) on delete cascade,
  match_id uuid references public.matches (id) on delete set null,
  reason text not null check (reason in ('abusive', 'sexual', 'hate', 'spam', 'underage', 'other')),
  details text check (char_length(details) <= 500),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index if not exists reports_reported_idx on public.reports (reported_id, created_at);
alter table public.reports enable row level security;

create table if not exists public.suspensions (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  suspended_until timestamptz not null,
  reason text not null,
  created_at timestamptz not null default now()
);
alter table public.suspensions enable row level security;

-- The other person in a match the caller took part in (null if the caller wasn't in it).
create or replace function public.match_partner(p_match_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select case when m.user_a = (select auth.uid()) then m.user_b else m.user_a end
  from public.matches m
  where m.id = p_match_id
    and (select auth.uid()) in (m.user_a, m.user_b);
$$;

create or replace function public.block_user(p_match_id uuid)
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
  insert into public.blocks (blocker_id, blocked_id)
  values (auth.uid(), other)
  on conflict do nothing;
end;
$$;

-- Report the other person in a match. Also blocks them.
create or replace function public.report_user(p_match_id uuid, p_reason text, p_details text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  other uuid := public.match_partner(p_match_id);
begin
  if other is null then
    raise exception 'Match not found';
  end if;

  -- One report per person per call.
  if not exists (
    select 1 from public.reports r
    where r.reporter_id = me and r.match_id = p_match_id
  ) then
    insert into public.reports (reporter_id, reported_id, match_id, reason, details)
    values (me, other, p_match_id, p_reason, nullif(trim(p_details), ''));
  end if;

  insert into public.blocks (blocker_id, blocked_id)
  values (me, other)
  on conflict do nothing;

  -- Automatic suspension: reported by 3+ different people in 7 days -> 7 days off matching.
  if (
    select count(distinct r.reporter_id) from public.reports r
    where r.reported_id = other and r.created_at > now() - interval '7 days'
  ) >= 3 then
    insert into public.suspensions (user_id, suspended_until, reason)
    values (other, now() + interval '7 days', 'Reported by 3 or more users')
    on conflict (user_id) do update
      set suspended_until = greatest(public.suspensions.suspended_until, excluded.suspended_until),
          reason = excluded.reason;
  end if;
end;
$$;

create or replace function public.list_blocked()
returns table (user_id uuid, display_name text, blocked_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select b.blocked_id, p.display_name, b.created_at
  from public.blocks b
  join public.profiles p on p.id = b.blocked_id
  where b.blocker_id = (select auth.uid())
  order by b.created_at desc;
$$;

create or replace function public.unblock_user(p_user_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.blocks b
  where b.blocker_id = (select auth.uid()) and b.blocked_id = p_user_id;
$$;

-- Matching again, now skipping blocked pairs (either direction) and suspended users.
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
  order by q.created_at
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

revoke execute on function public.match_partner(uuid) from public, anon, authenticated;
revoke execute on function public.block_user(uuid) from public, anon;
revoke execute on function public.report_user(uuid, text, text) from public, anon;
revoke execute on function public.list_blocked() from public, anon;
revoke execute on function public.unblock_user(uuid) from public, anon;
revoke execute on function public.find_match() from public, anon;
grant execute on function public.block_user(uuid) to authenticated;
grant execute on function public.report_user(uuid, text, text) to authenticated;
grant execute on function public.list_blocked() to authenticated;
grant execute on function public.unblock_user(uuid) to authenticated;
grant execute on function public.find_match() to authenticated;

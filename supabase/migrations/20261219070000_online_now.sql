-- "X people online now" at your level, and the best times to practise.
-- Only counts are ever returned; nobody can see who is online.

alter table public.profiles add column if not exists last_seen_at timestamptz;
create index if not exists profiles_level_last_seen_idx on public.profiles (level, last_seen_at);

-- The app calls this every couple of minutes while it is open. At most one write a minute per user.
create or replace function public.heartbeat()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profiles p
  set last_seen_at = now()
  where p.id = auth.uid()
    and (p.last_seen_at is null or p.last_seen_at < now() - interval '60 seconds');
$$;

-- Could these two people be matched? Same rules as find_match (blocks, suspensions, women-only).
create or replace function public.can_match(p_me uuid, p_other uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_me <> p_other
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = p_me and b.blocked_id = p_other)
         or (b.blocker_id = p_other and b.blocked_id = p_me)
    )
    and not exists (
      select 1 from public.suspensions s where s.user_id = p_other and s.suspended_until > now()
    )
    and (not coalesce((select p.women_only from public.profiles p where p.id = p_me), false)
         or public.trusted_woman(p_other))
    and (not coalesce((select p.women_only from public.profiles p where p.id = p_other), false)
         or public.trusted_woman(p_me));
$$;

-- p_utc_offset_min: the phone's Date.getTimezoneOffset() (minutes; India = -330),
-- so best hours come back in the user's local time (0-23).
create or replace function public.online_stats(p_utc_offset_min int default 0)
returns table (online int, searching int, best_hours int[])
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  my_level text;
  offset_min int := greatest(-840, least(840, coalesce(p_utc_offset_min, 0)));
begin
  if me is null then
    raise exception 'Not signed in';
  end if;
  select p.level into my_level from public.profiles p where p.id = me;

  return query
  select
    (select count(*)::int from public.profiles p
     where p.level = my_level
       and p.last_seen_at > now() - interval '3 minutes'
       and public.can_match(me, p.id)),
    (select count(*)::int from public.match_queue q
     where q.level = my_level
       and q.match_id is null
       and q.last_seen > now() - interval '15 seconds'
       and public.can_match(me, q.user_id)),
    -- The 3 busiest hours for calls at this level over the last 14 days (needs at least 10 calls).
    (select case when sum(c.n) >= 10 then array_agg(c.h order by c.n desc, c.h) end
     from (
       select extract(hour from (m.started_at at time zone 'UTC') - make_interval(mins => offset_min))::int as h,
              count(*) as n
       from public.matches m
       where m.level = my_level
         and m.kind = 'random'
         and m.started_at > now() - interval '14 days'
       group by 1
       order by 2 desc, 1
       limit 3
     ) c);
end;
$$;

revoke execute on function public.heartbeat() from public, anon;
grant execute on function public.heartbeat() to authenticated;
revoke execute on function public.can_match(uuid, uuid) from public, anon, authenticated;
grant execute on function public.can_match(uuid, uuid) to service_role;
revoke execute on function public.online_stats(int) from public, anon;
grant execute on function public.online_stats(int) to authenticated;

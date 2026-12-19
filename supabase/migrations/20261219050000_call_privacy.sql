-- Call privacy: "Who can call me" (friends / nobody) and women-only matching.

-- ---------- Profile settings ----------

alter table public.profiles
  -- Self-declared, optional. Only used for women-only matching; never shown to other people.
  add column if not exists gender text check (gender in ('woman', 'man', 'other')),
  -- A woman can choose to be matched only with other women.
  add column if not exists women_only boolean not null default false,
  -- Who can ring this person directly: their friends, or nobody.
  add column if not exists friend_calls text not null default 'friends' check (friend_calls in ('friends', 'nobody'));

alter table public.profiles drop constraint if exists profiles_women_only_needs_woman;
alter table public.profiles
  add constraint profiles_women_only_needs_woman check (not women_only or gender = 'woman');

-- Gender can be set once by the user. Changing it later goes through support,
-- so nobody can flip it just to get into the women-only pool.
create or replace function public.lock_gender()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.gender is not null
     and new.gender is distinct from old.gender
     and coalesce(auth.role(), '') = 'authenticated' then
    raise exception 'GENDER_LOCKED';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_lock_gender on public.profiles;
create trigger profiles_lock_gender
  before update of gender on public.profiles
  for each row execute function public.lock_gender();

-- ---------- Reports: "fake profile" ----------

alter table public.reports drop constraint if exists reports_reason_check;
alter table public.reports
  add constraint reports_reason_check
  check (reason in ('abusive', 'sexual', 'hate', 'spam', 'underage', 'fake_profile', 'other'));

-- A woman who isn't reported as fake by 2+ different people. Only these join women-only calls.
create or replace function public.trusted_woman(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles p where p.id = p_user and p.gender = 'woman')
     and (select count(distinct r.reporter_id) from public.reports r
          where r.reported_id = p_user and r.reason = 'fake_profile') < 2;
$$;

revoke execute on function public.trusted_woman(uuid) from public, anon, authenticated;
grant execute on function public.trusted_woman(uuid) to service_role;

-- ---------- Matching: respect women-only ----------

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
  my_lang text;
  my_interests text[];
  my_women_only boolean;
  i_am_trusted_woman boolean;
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

  select p.level, p.native_language, p.interests, p.women_only
  into my_level, my_lang, my_interests, my_women_only
  from public.profiles p where p.id = me;
  if my_level is null then
    raise exception 'Profile not set up';
  end if;
  i_am_trusted_woman := public.trusted_woman(me);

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
  join public.profiles p on p.id = q.user_id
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
    -- Women-only works both ways: I only get women, and women-only users only get (trusted) women.
    and (not my_women_only or public.trusted_woman(q.user_id))
    and (not p.women_only or i_am_trusted_woman)
  order by
    public.is_low_rated(q.user_id),
    -- Prefer a different native language: then English is the only shared language.
    coalesce(my_lang <> 'other' and p.native_language = my_lang, false),
    -- Prefer shared interests (something to talk about).
    cardinality(array(select unnest(p.interests) intersect select unnest(my_interests))) desc,
    q.created_at
  limit 1
  for update of q skip locked;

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

-- ---------- Friend calls: respect "Who can call me" ----------

create or replace function public.start_friend_call(p_friend uuid)
returns table (match_id uuid, room_name text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  me uuid := auth.uid();
  my_level text;
  new_room text;
  new_id uuid;
begin
  if not public.are_friends(me, p_friend) then raise exception 'You can only call friends'; end if;
  if public.is_blocked_pair(me, p_friend) then raise exception 'You cannot call this person'; end if;
  if public.is_suspended(me) then raise exception 'Your account is paused'; end if;
  if exists (select 1 from public.profiles p where p.id = p_friend and p.friend_calls = 'nobody') then
    raise exception 'NOT_TAKING_CALLS';
  end if;
  if exists (
    select 1 from public.matches m
    where m.kind = 'friend' and m.user_a = me and m.created_at > now() - interval '20 seconds'
  ) then
    raise exception 'Please wait a few seconds before calling again';
  end if;
  if (select count(*) from public.matches m
      where m.kind = 'friend' and m.user_a = me and m.created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Too many calls in the last hour';
  end if;

  select p.level into my_level from public.profiles p where p.id = me;
  new_room := 'friend_' || replace(gen_random_uuid()::text, '-', '');
  insert into public.matches as m (room_name, user_a, user_b, level, kind)
  values (new_room, me, p_friend, coalesce(my_level, 'intermediate'), 'friend')
  returning m.id into new_id;
  return query select new_id, new_room;
end;
$$;

-- list_friends exposes whether each friend takes calls, so the app can hide the Call button.
create or replace function public.friend_takes_calls(p_friend uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.are_friends(auth.uid(), p_friend)
     and exists (select 1 from public.profiles p where p.id = p_friend and p.friend_calls = 'friends');
$$;

revoke execute on function public.friend_takes_calls(uuid) from public, anon;
grant execute on function public.friend_takes_calls(uuid) to authenticated;

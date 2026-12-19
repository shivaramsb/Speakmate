-- Friends, messages and "Call again".
-- Safety rules (all enforced here, not just in the app):
--   * You can only send a friend request to someone you had a call with in the last 7 days.
--   * Messages and calls only after the request is accepted. Text only, links are refused.
--   * A declined request cannot be sent again for 30 days (the sender is not told).
--   * Limits: 30 pending requests, 20 messages a minute, 1 friend call every 20 s (10 an hour).
--   * Blocking removes the friendship. Suspended users cannot message or call.
--   * Deleting an account deletes its friendships and messages (cascade).

-- ---------- Tables ----------

alter table public.matches
  add column if not exists kind text not null default 'random' check (kind in ('random', 'friend'));

create table public.friendships (
  user_a uuid not null references auth.users (id) on delete cascade,
  user_b uuid not null references auth.users (id) on delete cascade,
  status text not null check (status in ('pending', 'accepted', 'declined')),
  requested_by uuid not null references auth.users (id) on delete cascade,
  match_id uuid references public.matches (id) on delete set null, -- the call they met in (used for reports)
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  a_notified_at timestamptz, -- last "new message" push to user_a (to avoid a push per message)
  b_notified_at timestamptz,
  primary key (user_a, user_b),
  check (user_a < user_b)
);

create index friendships_user_b_idx on public.friendships (user_b);
alter table public.friendships enable row level security;
create policy "See own friendships" on public.friendships
  for select to authenticated using ((select auth.uid()) in (user_a, user_b));

create table public.messages (
  id bigint generated always as identity primary key,
  sender_id uuid not null references auth.users (id) on delete cascade,
  recipient_id uuid not null references auth.users (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index messages_pair_idx on public.messages
  (least(sender_id, recipient_id), greatest(sender_id, recipient_id), created_at desc);
create index messages_unread_idx on public.messages (recipient_id, sender_id) where read_at is null;
create index messages_sender_time_idx on public.messages (sender_id, created_at desc);

-- ---------- Helpers ----------

create or replace function public.are_friends(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.friendships f
    where f.user_a = least(p_a, p_b) and f.user_b = greatest(p_a, p_b) and f.status = 'accepted'
  );
$$;

create or replace function public.is_blocked_pair(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.blocks b
    where (b.blocker_id = p_a and b.blocked_id = p_b) or (b.blocker_id = p_b and b.blocked_id = p_a)
  );
$$;

create or replace function public.is_suspended(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.suspensions s where s.user_id = p_user and s.suspended_until > now());
$$;

-- Messages are visible to the two people only while they are friends
-- (after unfriending or blocking, the chat disappears from both apps).
alter table public.messages enable row level security;
create policy "Friends read their messages" on public.messages
  for select to authenticated
  using (
    (select auth.uid()) in (sender_id, recipient_id)
    and public.are_friends(sender_id, recipient_id)
  );

-- Live updates in the app (new messages, incoming friend calls, declined calls). RLS still applies.
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'messages') then
    alter publication supabase_realtime add table public.messages;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'matches') then
    alter publication supabase_realtime add table public.matches;
  end if;
end $$;

-- Blocking someone ends the friendship.
create or replace function public.remove_friendship_on_block()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.friendships f
  where f.user_a = least(new.blocker_id, new.blocked_id) and f.user_b = greatest(new.blocker_id, new.blocked_id);
  return new;
end;
$$;

create trigger blocks_remove_friendship
  after insert on public.blocks
  for each row execute function public.remove_friendship_on_block();

-- ---------- Friend requests ----------

-- Send a request to the person from a call. Returns 'pending', 'accepted' (they had asked you
-- too, so you are now friends) or 'friends' (already friends).
create or replace function public.send_friend_request(p_match_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  me uuid := auth.uid();
  other uuid := public.match_partner(p_match_id);
  existing public.friendships;
begin
  if other is null then raise exception 'Match not found'; end if;
  if not exists (
    select 1 from public.matches m
    where m.id = p_match_id and m.started_at is not null and m.created_at > now() - interval '7 days'
  ) then
    raise exception 'You can only add people you talked with in the last 7 days';
  end if;
  if public.is_blocked_pair(me, other) then raise exception 'You cannot add this person'; end if;
  if public.is_suspended(me) then raise exception 'Your account is paused'; end if;

  select * into existing from public.friendships f
  where f.user_a = least(me, other) and f.user_b = greatest(me, other);

  if found then
    if existing.status = 'accepted' then return 'friends'; end if;
    if existing.status = 'pending' and existing.requested_by = other then
      update public.friendships f set status = 'accepted', responded_at = now()
      where f.user_a = existing.user_a and f.user_b = existing.user_b;
      return 'accepted';
    end if;
    if existing.status = 'pending' then return 'pending'; end if;
    -- Declined: quietly look "pending" to the sender for 30 days, then allow a new request.
    if existing.status = 'declined' and existing.responded_at > now() - interval '30 days' then return 'pending'; end if;
  end if;

  if (select count(*) from public.friendships f where f.requested_by = me and f.status = 'pending') >= 30 then
    raise exception 'TOO_MANY_REQUESTS';
  end if;

  insert into public.friendships as f (user_a, user_b, status, requested_by, match_id)
  values (least(me, other), greatest(me, other), 'pending', me, p_match_id)
  on conflict (user_a, user_b) do update
    set status = 'pending', requested_by = me, match_id = p_match_id, created_at = now(), responded_at = null;
  return 'pending';
end;
$$;

create or replace function public.respond_friend_request(p_from uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  update public.friendships f
  set status = case when p_accept then 'accepted' else 'declined' end, responded_at = now()
  where f.user_a = least(me, p_from) and f.user_b = greatest(me, p_from)
    and f.status = 'pending' and f.requested_by = p_from;
  if not found then raise exception 'Request not found'; end if;
end;
$$;

-- Unfriend, or cancel a request you sent.
create or replace function public.remove_friend(p_friend uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  delete from public.friendships f
  where f.user_a = least(me, p_friend) and f.user_b = greatest(me, p_friend)
    and (f.status = 'accepted' or (f.status = 'pending' and f.requested_by = me));
end;
$$;

-- Friends and requests, newest activity first. Declined requests are not shown.
create or replace function public.list_friends()
returns table (
  friend_id uuid,
  display_name text,
  status text,
  requested_by_me boolean,
  match_id uuid,
  last_message text,
  last_message_at timestamptz,
  last_message_mine boolean,
  unread int
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select auth.uid() as id),
  mine as (
    select case when f.user_a = me.id then f.user_b else f.user_a end as friend_id, f.*
    from public.friendships f, me
    where me.id in (f.user_a, f.user_b) and f.status in ('pending', 'accepted')
  )
  select
    m.friend_id,
    p.display_name,
    m.status,
    m.requested_by = (select id from me),
    m.match_id,
    lm.body,
    lm.created_at,
    lm.sender_id = (select id from me),
    (select count(*)::int from public.messages x
      where x.sender_id = m.friend_id and x.recipient_id = (select id from me) and x.read_at is null
        and m.status = 'accepted')
  from mine m
  join public.profiles p on p.id = m.friend_id
  left join lateral (
    select x.body, x.created_at, x.sender_id from public.messages x
    where m.status = 'accepted'
      and least(x.sender_id, x.recipient_id) = least(m.friend_id, (select id from me))
      and greatest(x.sender_id, x.recipient_id) = greatest(m.friend_id, (select id from me))
    order by x.created_at desc
    limit 1
  ) lm on true
  order by coalesce(lm.created_at, m.responded_at, m.created_at) desc;
$$;

-- ---------- Messages ----------

create or replace function public.send_message(p_to uuid, p_body text)
returns table (id bigint, created_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  me uuid := auth.uid();
  clean text := btrim(p_body);
  new_id bigint;
  new_at timestamptz;
begin
  if not public.are_friends(me, p_to) then raise exception 'You can only message friends'; end if;
  if public.is_blocked_pair(me, p_to) then raise exception 'You cannot message this person'; end if;
  if public.is_suspended(me) then raise exception 'Your account is paused'; end if;
  if clean is null or char_length(clean) = 0 then raise exception 'Message is empty'; end if;
  if char_length(clean) > 1000 then raise exception 'Message is too long'; end if;
  -- No links: they are the main way scams and spam spread.
  if clean ~* '(https?://|www\.|[a-z0-9-]+\.(com|in|net|org|io|co|me|xyz|link|app|ly|gg|info|site|online|shop)\M)' then
    raise exception 'LINKS_NOT_ALLOWED';
  end if;
  if (select count(*) from public.messages x where x.sender_id = me and x.created_at > now() - interval '1 minute') >= 20 then
    raise exception 'Slow down a little: too many messages';
  end if;

  insert into public.messages as x (sender_id, recipient_id, body)
  values (me, p_to, clean)
  returning x.id, x.created_at into new_id, new_at;
  return query select new_id, new_at;
end;
$$;

create or replace function public.mark_read(p_friend uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.messages x set read_at = now()
  where x.sender_id = p_friend and x.recipient_id = (select auth.uid()) and x.read_at is null;
$$;

-- ---------- Friend calls ----------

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

-- ---------- Permissions ----------

-- are_friends is used by the messages read policy, so signed-in users need to be able to run it.
revoke execute on function public.are_friends(uuid, uuid) from public, anon;
grant execute on function public.are_friends(uuid, uuid) to authenticated;
revoke execute on function public.is_blocked_pair(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.is_suspended(uuid) from public, anon, authenticated;
grant execute on function public.are_friends(uuid, uuid) to service_role;
grant execute on function public.is_blocked_pair(uuid, uuid) to service_role;
grant execute on function public.is_suspended(uuid) to service_role;

revoke execute on function public.send_friend_request(uuid) from public, anon;
revoke execute on function public.respond_friend_request(uuid, boolean) from public, anon;
revoke execute on function public.remove_friend(uuid) from public, anon;
revoke execute on function public.list_friends() from public, anon;
revoke execute on function public.send_message(uuid, text) from public, anon;
revoke execute on function public.mark_read(uuid) from public, anon;
revoke execute on function public.start_friend_call(uuid) from public, anon;
grant execute on function public.send_friend_request(uuid) to authenticated;
grant execute on function public.respond_friend_request(uuid, boolean) to authenticated;
grant execute on function public.remove_friend(uuid) to authenticated;
grant execute on function public.list_friends() to authenticated;
grant execute on function public.send_message(uuid, text) to authenticated;
grant execute on function public.mark_read(uuid) to authenticated;
grant execute on function public.start_friend_call(uuid) to authenticated;

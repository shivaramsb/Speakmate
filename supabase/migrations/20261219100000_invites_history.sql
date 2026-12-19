-- Invite a friend (both get 7 days of Premium) and call history (with topics talked about).

-- =====================================================================
-- Free Premium days (invite rewards), separate from paid subscriptions
-- =====================================================================

-- Kept apart from public.premium, which mirrors RevenueCat and is overwritten on every sync.
create table if not exists public.premium_grants (
  user_id uuid primary key references auth.users (id) on delete cascade,
  expires_at timestamptz not null,
  updated_at timestamptz not null default now()
);
alter table public.premium_grants enable row level security;
drop policy if exists "Read own premium grant" on public.premium_grants;
create policy "Read own premium grant" on public.premium_grants
  for select to authenticated using (user_id = (select auth.uid()));

-- Premium = a paid subscription OR free days from invites.
create or replace function public.is_premium(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.premium p where p.user_id = p_user and p.expires_at > now())
      or exists (select 1 from public.premium_grants g where g.user_id = p_user and g.expires_at > now());
$$;

-- Adds days on top of any free days still left.
create or replace function public.grant_premium_days(p_user uuid, p_days int)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.premium_grants as g (user_id, expires_at)
  values (p_user, now() + make_interval(days => p_days))
  on conflict (user_id) do update
    set expires_at = greatest(g.expires_at, now()) + make_interval(days => p_days),
        updated_at = now();
$$;

-- =====================================================================
-- Invites
-- =====================================================================

alter table public.profiles add column if not exists invite_code text unique;

create table if not exists public.referrals (
  invitee_id uuid primary key references auth.users (id) on delete cascade,
  inviter_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  -- The inviter is rewarded once the friend finishes a real call (2+ minutes), so fake accounts earn nothing.
  inviter_rewarded_at timestamptz
);
create index if not exists referrals_inviter_idx on public.referrals (inviter_id);
alter table public.referrals enable row level security;
-- No policies: only the functions below read or write it.

-- Rules
--   * Code must be used within 14 days of creating the account, once, and not your own.
--   * Your friend gets 7 days now. You get 7 days when they finish their first 2+ minute call.
--   * An inviter is rewarded for at most 10 friends.

create or replace function public.my_invite()
returns table (code text, invited int, rewarded int, can_redeem boolean, free_until timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_code text;
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- no 0/O, 1/I
begin
  if me is null then raise exception 'Not signed in'; end if;
  select p.invite_code into v_code from public.profiles p where p.id = me;
  while v_code is null loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    begin
      update public.profiles p set invite_code = v_code where p.id = me;
    exception when unique_violation then
      v_code := null; -- taken, try another
    end;
  end loop;

  return query
  select v_code,
         (select count(*)::int from public.referrals r where r.inviter_id = me),
         (select count(*)::int from public.referrals r where r.inviter_id = me and r.inviter_rewarded_at is not null),
         not exists (select 1 from public.referrals r where r.invitee_id = me)
           and (select u.created_at from auth.users u where u.id = me) > now() - interval '14 days',
         (select g.expires_at from public.premium_grants g where g.user_id = me and g.expires_at > now());
end;
$$;

create or replace function public.redeem_invite(p_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  inviter uuid;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if exists (select 1 from public.referrals r where r.invitee_id = me) then
    raise exception 'INVITE_ALREADY_USED';
  end if;
  if (select u.created_at from auth.users u where u.id = me) < now() - interval '14 days' then
    raise exception 'INVITE_TOO_LATE';
  end if;

  select p.id into inviter from public.profiles p where p.invite_code = upper(trim(p_code));
  if inviter is null then raise exception 'INVITE_NOT_FOUND'; end if;
  if inviter = me then raise exception 'INVITE_OWN_CODE'; end if;

  insert into public.referrals (invitee_id, inviter_id) values (me, inviter);
  perform public.grant_premium_days(me, 7);
end;
$$;

-- Sends one push to all of a user's devices (no-op without tokens).
create or replace function public.push_to_user(p_user uuid, p_title text, p_body text, p_url text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  msgs jsonb;
begin
  select jsonb_agg(jsonb_build_object(
           'to', t.token, 'title', p_title, 'body', p_body,
           'data', jsonb_build_object('url', p_url), 'channelId', 'friends', 'sound', 'default'))
  into msgs
  from public.push_tokens t where t.user_id = p_user;
  if msgs is not null then
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := msgs,
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
    );
  end if;
end;
$$;

-- When a call ends: if either person was invited and this is a real call, reward their inviter.
create or replace function public.reward_inviter_after_call()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  if new.ended_at is null or old.ended_at is not null or new.started_at is null
     or new.ended_at - new.started_at < interval '2 minutes' then
    return new;
  end if;

  for r in
    select f.invitee_id, f.inviter_id, p.display_name
    from public.referrals f
    join public.profiles p on p.id = f.invitee_id
    where f.invitee_id in (new.user_a, new.user_b)
      and f.inviter_id is not null
      and f.inviter_rewarded_at is null
    for update of f
  loop
    update public.referrals f set inviter_rewarded_at = now() where f.invitee_id = r.invitee_id;
    if (select count(*) from public.referrals x
        where x.inviter_id = r.inviter_id and x.inviter_rewarded_at is not null) <= 10 then
      perform public.grant_premium_days(r.inviter_id, 7);
      perform public.push_to_user(
        r.inviter_id,
        '🎁 You got 7 days of Premium!',
        format('%s finished their first call on SpeakMate. Thanks for inviting them!', r.display_name),
        '/invite');
    end if;
  end loop;
  return new;
end;
$$;

drop trigger if exists matches_reward_inviter on public.matches;
create trigger matches_reward_inviter
  after update of ended_at on public.matches
  for each row execute function public.reward_inviter_after_call();

-- =====================================================================
-- Call history
-- =====================================================================

-- Topic cards shown during the call (either person adds them; at most 5).
alter table public.matches add column if not exists topics text[] not null default '{}';

create or replace function public.add_match_topic(p_match_id uuid, p_topic text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.matches m
  set topics = m.topics || left(p_topic, 200)
  where m.id = p_match_id
    and (select auth.uid()) in (m.user_a, m.user_b)
    and not (left(p_topic, 200) = any (m.topics))
    and cardinality(m.topics) < 5;
$$;

-- My last 50 calls that really happened. Partners I blocked (or who blocked me) are left out.
-- partner_id is needed for "Call again" (friends) and for the friend-request notification.
create or replace function public.call_history()
returns table (
  match_id uuid, partner_name text, kind text, started_at timestamptz, minutes int, topics text[],
  partner_id uuid, friend_status text, can_add_friend boolean
)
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
  with mine as (
    select m.id, m.kind, m.started_at, m.ended_at, m.topics,
           case when m.user_a = me then m.user_b else m.user_a end as partner
    from public.matches m
    where me in (m.user_a, m.user_b)
      and m.started_at is not null
      and m.ended_at > m.started_at
    order by m.started_at desc
    limit 50
  )
  select x.id, p.display_name, x.kind, x.started_at,
         floor(least(extract(epoch from (x.ended_at - x.started_at)) / 60, 600))::int,
         x.topics,
         x.partner,
         case when f.status in ('accepted', 'pending') then f.status end,
         coalesce(f.status, 'none') not in ('accepted', 'pending') and x.started_at > now() - interval '7 days'
  from mine x
  join public.profiles p on p.id = x.partner
  left join public.friendships f
    on f.user_a = least(me, x.partner) and f.user_b = greatest(me, x.partner)
  where not public.is_blocked_pair(me, x.partner)
  order by x.started_at desc;
end;
$$;

-- =====================================================================
-- Permissions
-- =====================================================================

revoke execute on function public.grant_premium_days(uuid, int) from public, anon, authenticated;
revoke execute on function public.push_to_user(uuid, text, text, text) from public, anon, authenticated;
revoke execute on function public.reward_inviter_after_call() from public, anon, authenticated;
revoke execute on function public.my_invite() from public, anon;
revoke execute on function public.redeem_invite(text) from public, anon;
revoke execute on function public.add_match_topic(uuid, text) from public, anon;
revoke execute on function public.call_history() from public, anon;
grant execute on function public.my_invite() to authenticated;
grant execute on function public.redeem_invite(text) to authenticated;
grant execute on function public.add_match_topic(uuid, text) to authenticated;
grant execute on function public.call_history() to authenticated;

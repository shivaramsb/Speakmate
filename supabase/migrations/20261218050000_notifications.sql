-- Push notifications: device tokens, alert preferences and rate limits.
-- Run this once in Supabase: Dashboard > SQL Editor > New query > paste > Run.

-- Whether this user wants "someone is looking for a partner" alerts.
alter table public.profiles add column if not exists partner_alerts boolean not null default true;

-- Expo push tokens, one row per device. A token belongs to whoever registered it last.
create table if not exists public.push_tokens (
  token text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  updated_at timestamptz not null default now()
);
create index if not exists push_tokens_user_idx on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;

-- Rate limits for partner alerts.
create table if not exists public.alert_state (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  last_alerted_at timestamptz,   -- when this user last RECEIVED an alert
  last_requested_at timestamptz  -- when this user's search last SENT alerts
);
alter table public.alert_state enable row level security;

create or replace function public.register_push_token(p_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.push_tokens (token, user_id)
  values (p_token, (select auth.uid()))
  on conflict (token) do update set user_id = excluded.user_id, updated_at = now();
$$;

create or replace function public.unregister_push_token(p_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_tokens t where t.token = p_token and t.user_id = (select auth.uid());
$$;

-- Called by the notify-partners Edge Function (server only).
-- Picks who to alert for a searching user, records the alert times, and returns their tokens.
-- Returns nothing if this searcher already sent alerts in the last 10 minutes.
create or replace function public.claim_partner_alert_targets(p_searcher uuid)
returns table (user_id uuid, token text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  searcher_level text;
  targets uuid[];
begin
  select p.level into searcher_level from public.profiles p where p.id = p_searcher;
  if searcher_level is null then
    return;
  end if;

  -- Searcher rate limit: one round of alerts per 10 minutes.
  insert into public.alert_state as s (user_id, last_requested_at)
  values (p_searcher, now())
  on conflict (user_id) do update set last_requested_at = now()
  where s.last_requested_at is null or s.last_requested_at < now() - interval '10 minutes';
  if not found then
    return;
  end if;

  select array_agg(c.id) into targets
  from (
    select p.id
    from public.profiles p
    left join public.alert_state s on s.user_id = p.id
    where p.id <> p_searcher
      and p.level = searcher_level
      and p.partner_alerts
      and exists (select 1 from public.push_tokens t where t.user_id = p.id)
      and (s.last_alerted_at is null or s.last_alerted_at < now() - interval '3 hours')
      -- not already searching
      and not exists (
        select 1 from public.match_queue q
        where q.user_id = p.id and q.last_seen > now() - interval '30 seconds'
      )
      -- not blocked either way
      and not exists (
        select 1 from public.blocks b
        where (b.blocker_id = p_searcher and b.blocked_id = p.id)
           or (b.blocker_id = p.id and b.blocked_id = p_searcher)
      )
      -- not suspended
      and not exists (
        select 1 from public.suspensions x where x.user_id = p.id and x.suspended_until > now()
      )
    order by s.last_alerted_at nulls first
    limit 20
  ) c;

  if targets is null then
    return;
  end if;

  insert into public.alert_state as s (user_id, last_alerted_at)
  select unnest(targets), now()
  on conflict (user_id) do update set last_alerted_at = now();

  return query
  select t.user_id, t.token from public.push_tokens t where t.user_id = any (targets);
end;
$$;

revoke execute on function public.register_push_token(text) from public, anon;
revoke execute on function public.unregister_push_token(text) from public, anon;
revoke execute on function public.claim_partner_alert_targets(uuid) from public, anon, authenticated;
grant execute on function public.register_push_token(text) to authenticated;
grant execute on function public.unregister_push_token(text) to authenticated;
grant execute on function public.claim_partner_alert_targets(uuid) to service_role;

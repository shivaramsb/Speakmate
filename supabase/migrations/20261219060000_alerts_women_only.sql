-- Partner alerts follow women-only matching: only alert people who could actually be matched
-- with the searcher (a women-only woman alerts only women; women-only women are alerted only by women).

create or replace function public.claim_partner_alert_targets(p_searcher uuid)
returns table (user_id uuid, token text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  searcher_level text;
  searcher_women_only boolean;
  searcher_trusted_woman boolean;
  targets uuid[];
begin
  select p.level, p.women_only into searcher_level, searcher_women_only
  from public.profiles p where p.id = p_searcher;
  searcher_trusted_woman := public.trusted_woman(p_searcher);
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
      -- could actually be matched: women-only works both ways (same rule as find_match)
      and (not searcher_women_only or public.trusted_woman(p.id))
      and (not p.women_only or searcher_trusted_woman)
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

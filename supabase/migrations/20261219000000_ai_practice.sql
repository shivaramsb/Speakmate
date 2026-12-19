-- AI practice partner: daily free limits, so one person can't run up the Claude bill.
-- Conversations themselves are NOT stored: only a counter per user per day.

create table public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  replies int not null default 0,
  feedbacks int not null default 0,
  primary key (user_id, day)
);

alter table public.ai_usage enable row level security;

-- Users can see their own counters (to show "x left today"); only the server changes them.
create policy "Read own AI usage" on public.ai_usage
  for select to authenticated using (user_id = (select auth.uid()));

-- Uses one unit of the user's daily allowance. Returns false when the limit is reached.
-- p_kind: 'reply' (one AI answer) or 'feedback' (one end-of-session report).
create or replace function public.use_ai_quota(p_user uuid, p_kind text, p_limit int)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'utc')::date;
  used int;
begin
  if p_kind not in ('reply', 'feedback') then
    raise exception 'unknown kind %', p_kind;
  end if;

  insert into public.ai_usage (user_id, day) values (p_user, today)
  on conflict (user_id, day) do nothing;

  if p_kind = 'reply' then
    update public.ai_usage set replies = replies + 1
    where user_id = p_user and day = today and replies < p_limit
    returning replies into used;
  else
    update public.ai_usage set feedbacks = feedbacks + 1
    where user_id = p_user and day = today and feedbacks < p_limit
    returning feedbacks into used;
  end if;

  return used is not null;
end;
$$;

revoke execute on function public.use_ai_quota(uuid, text, int) from public, anon, authenticated;
grant execute on function public.use_ai_quota(uuid, text, int) to service_role;

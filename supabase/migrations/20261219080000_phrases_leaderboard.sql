-- Saved phrases with a quick daily review, a weekly leaderboard, and badge counters.

-- =====================================================================
-- Saved phrases
-- =====================================================================

create table if not exists public.saved_phrases (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('correction', 'phrase')),
  -- The good English: the corrected sentence, or the useful phrase.
  phrase text not null check (char_length(phrase) between 1 and 300),
  -- Corrections only: what the learner actually said.
  original text check (char_length(original) <= 300),
  -- Why it's better / what the phrase means.
  note text check (char_length(note) <= 300),
  created_at timestamptz not null default now(),
  -- Spaced review: box 0-5; each "I knew it" moves it up and waits longer.
  box smallint not null default 0,
  due_at timestamptz not null default now() + interval '20 hours',
  reviews int not null default 0,
  unique (user_id, phrase)
);
create index if not exists saved_phrases_due_idx on public.saved_phrases (user_id, due_at);

alter table public.saved_phrases enable row level security;
drop policy if exists "Read own phrases" on public.saved_phrases;
create policy "Read own phrases" on public.saved_phrases
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "Delete own phrases" on public.saved_phrases;
create policy "Delete own phrases" on public.saved_phrases
  for delete to authenticated using (user_id = (select auth.uid()));
-- Inserts and reviews go through the functions below (limits and scheduling).

create or replace function public.save_phrase(p_kind text, p_phrase text, p_original text default null, p_note text default null)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_id bigint;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if (select count(*) from public.saved_phrases s where s.user_id = me) >= 500 then
    raise exception 'PHRASE_LIMIT';
  end if;
  insert into public.saved_phrases (user_id, kind, phrase, original, note)
  values (me, p_kind, left(trim(p_phrase), 300), left(nullif(trim(p_original), ''), 300), left(nullif(trim(p_note), ''), 300))
  on conflict (user_id, phrase) do update set note = coalesce(excluded.note, public.saved_phrases.note)
  returning id into v_id;
  return v_id;
end;
$$;

-- Which days someone did a review (for the "review streak" badge).
create table if not exists public.review_days (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  primary key (user_id, day)
);
alter table public.review_days enable row level security;
-- No policies: only the functions here read or write it.

-- Waits after each correct answer: 1, 3, 7, 14, 30, 60 days. "Still learning" -> again tomorrow.
create or replace function public.review_phrase(p_id bigint, p_knew boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  waits int[] := array[1, 3, 7, 14, 30, 60];
  new_box smallint;
begin
  select case when p_knew then least(s.box + 1, 5) else 0 end into new_box
  from public.saved_phrases s where s.id = p_id and s.user_id = auth.uid();
  if new_box is null then raise exception 'Phrase not found'; end if;

  update public.saved_phrases s
  set box = new_box,
      -- a few hours early, so "tomorrow" always counts as due tomorrow
      due_at = now() + make_interval(days => waits[new_box + 1]) - interval '4 hours',
      reviews = s.reviews + 1
  where s.id = p_id;

  insert into public.review_days (user_id, day) values (auth.uid(), current_date)
  on conflict do nothing;
end;
$$;

-- =====================================================================
-- Weekly leaderboard
-- =====================================================================

-- People can hide themselves from leaderboards (Privacy & safety).
alter table public.profiles add column if not exists show_on_leaderboard boolean not null default true;

-- XP this week (Monday 00:00 UTC onwards): same rule as get_my_stats.
-- p_scope 'level' = everyone at my level; 'friends' = me and my friends.
create or replace function public.weekly_leaderboard(p_scope text default 'level')
returns table (rank int, display_name text, xp int, minutes int, is_me boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  me uuid := auth.uid();
  my_level text;
  week_start timestamptz := date_trunc('week', now() at time zone 'UTC') at time zone 'UTC';
begin
  if me is null then raise exception 'Not signed in'; end if;
  select p.level into my_level from public.profiles p where p.id = me;

  return query
  with calls as (
    select u.uid,
           floor(least(extract(epoch from (m.ended_at - m.started_at)) / 60, 30))::int as mins
    from public.matches m
    cross join lateral (values (m.user_a), (m.user_b)) as u(uid)
    where m.started_at >= week_start
      and m.ended_at > m.started_at
  ),
  totals as (
    select c.uid,
           sum(c.mins + case when c.mins >= 2 then 5 else 0 end)::int as xp,
           sum(c.mins)::int as minutes
    from calls c
    group by c.uid
  ),
  people as (
    select p.id, p.display_name
    from public.profiles p
    where (p.id = me or p.show_on_leaderboard)
      and case when p_scope = 'friends'
               then p.id = me or public.are_friends(me, p.id)
               else p.level = my_level end
      and not exists (select 1 from public.suspensions s where s.user_id = p.id and s.suspended_until > now())
      and (p.id = me or not public.is_blocked_pair(me, p.id))
  ),
  ranked as (
    select (row_number() over (order by coalesce(t.xp, 0) desc, coalesce(t.minutes, 0) desc, pe.id))::int as rk,
           pe.id, pe.display_name, coalesce(t.xp, 0) as xp, coalesce(t.minutes, 0) as minutes
    from people pe
    left join totals t on t.uid = pe.id
    where coalesce(t.xp, 0) > 0 or pe.id = me
  )
  select r.rk, r.display_name, r.xp, r.minutes, r.id = me
  from ranked r
  where r.rk <= 20 or r.id = me
  order by r.rk;
end;
$$;

-- =====================================================================
-- Badge counters (badges themselves are defined in the app)
-- =====================================================================

create or replace function public.badge_counts()
returns table (friends int, saved_phrases int, reviews int, review_days int, ai_feedbacks int)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select count(*)::int from public.friendships f
      where f.status = 'accepted' and (select auth.uid()) in (f.user_a, f.user_b)),
    (select count(*)::int from public.saved_phrases s where s.user_id = (select auth.uid())),
    (select coalesce(sum(s.reviews), 0)::int from public.saved_phrases s where s.user_id = (select auth.uid())),
    (select count(*)::int from public.review_days d where d.user_id = (select auth.uid())),
    (select coalesce(sum(a.feedbacks), 0)::int from public.ai_usage a where a.user_id = (select auth.uid()));
$$;

-- =====================================================================
-- Permissions
-- =====================================================================

revoke execute on function public.save_phrase(text, text, text, text) from public, anon;
revoke execute on function public.review_phrase(bigint, boolean) from public, anon;
revoke execute on function public.weekly_leaderboard(text) from public, anon;
revoke execute on function public.badge_counts() from public, anon;
grant execute on function public.save_phrase(text, text, text, text) to authenticated;
grant execute on function public.review_phrase(bigint, boolean) to authenticated;
grant execute on function public.weekly_leaderboard(text) to authenticated;
grant execute on function public.badge_counts() to authenticated;

-- "About you": interests, occupation, goals and native language.
-- Used to pick better partners (shared interests, different native language), to show
-- "You both like ..." in calls, and to personalise AI practice.
-- Only fixed choices are accepted, because partners can see them. Keep in sync with
-- src/constants/about.ts.

alter table public.profiles
  add column interests text[] not null default '{}',
  add column occupation text,
  add column goals text[] not null default '{}',
  add column native_language text,
  add column about_completed_at timestamptz;

alter table public.profiles
  add constraint profiles_interests_valid check (
    cardinality(interests) <= 8 and interests <@ array[
      'travel', 'movies', 'music', 'sports', 'cricket', 'food', 'technology', 'business',
      'books', 'gaming', 'fitness', 'art', 'science', 'nature', 'fashion', 'photography',
      'pets', 'history', 'cars', 'news'
    ]::text[]
  ),
  add constraint profiles_goals_valid check (
    cardinality(goals) <= 3 and goals <@ array[
      'job', 'work', 'study_abroad', 'exams', 'travel', 'daily', 'confidence'
    ]::text[]
  ),
  add constraint profiles_occupation_valid check (
    occupation is null or occupation in (
      'student', 'working', 'job_seeker', 'business', 'homemaker', 'retired', 'other'
    )
  ),
  add constraint profiles_native_language_valid check (
    native_language is null or native_language in (
      'hindi', 'marathi', 'bengali', 'telugu', 'tamil', 'gujarati', 'kannada', 'malayalam',
      'punjabi', 'odia', 'urdu', 'nepali', 'arabic', 'spanish', 'portuguese', 'french',
      'chinese', 'indonesian', 'other'
    )
  );

-- What you can see about your partner in a call: first name, interests, what they do and their
-- goals. Native language is NOT shown; it is only used for matching.
create or replace function public.partner_card(p_match_id uuid)
returns table (display_name text, interests text[], occupation text, goals text[])
language sql
stable
security definer
set search_path = ''
as $$
  select p.display_name, p.interests, p.occupation, p.goals
  from public.profiles p
  where p.id = public.match_partner(p_match_id);
$$;

revoke execute on function public.partner_card(uuid) from public, anon;
grant execute on function public.partner_card(uuid) to authenticated;

-- Matching: same as before (same level, not blocked, not suspended, low-rated last), but
-- among the people waiting it now prefers a different native language and shared interests.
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

  select p.level, p.native_language, p.interests into my_level, my_lang, my_interests
  from public.profiles p where p.id = me;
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

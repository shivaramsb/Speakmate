-- Admin dashboard: review reports, suspensions and reported group rooms from the app (no SQL).
--
-- Who is an admin is stored only here, on the server. Add yourself once in the SQL Editor:
--   insert into public.admins (user_id) select id from auth.users where email = 'you@example.com';
--
-- Every admin_* function checks is_admin() first, so a normal account calling them gets an error,
-- even if it finds the screen. Every action is written to admin_actions (who, what, when, why).

create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;

create table if not exists public.admin_actions (
  id bigint generated always as identity primary key,
  admin_id uuid references auth.users (id) on delete set null,
  target_user uuid references auth.users (id) on delete set null,
  target_room uuid references public.group_rooms (id) on delete set null,
  action text not null,
  note text check (char_length(note) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists admin_actions_user_idx on public.admin_actions (target_user, created_at desc);
alter table public.admin_actions enable row level security;

-- What happened to a report once an admin looked at it.
alter table public.reports add column if not exists reviewed_by uuid references auth.users (id) on delete set null;
alter table public.reports add column if not exists outcome text;
create index if not exists reports_open_idx on public.reports (reported_id) where reviewed_at is null;

-- Who suspended someone (null = the automatic rule).
alter table public.suspensions add column if not exists by_admin uuid references auth.users (id) on delete set null;

-- No policies on these tables: only the functions below read or change them.

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.user_id = (select auth.uid()));
$$;

create or replace function public.admin_check()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'NOT_ADMIN';
  end if;
  return auth.uid();
end;
$$;

-- ---------- Overview ----------

create or replace function public.admin_overview()
returns table (open_reports bigint, people_to_review bigint, active_suspensions bigint,
               rooms_to_review bigint, reports_7d bigint, new_users_7d bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.admin_check();
  return query select
    (select count(*) from public.reports r where r.reviewed_at is null),
    (select count(distinct r.reported_id) from public.reports r where r.reviewed_at is null and r.reported_id is not null),
    (select count(*) from public.suspensions s where s.suspended_until > now()),
    (select count(*) from public.group_rooms g
      where g.hidden and not exists (select 1 from public.admin_actions a
                                     where a.target_room = g.id and a.action in ('room_restore', 'room_close'))),
    (select count(*) from public.reports r where r.created_at > now() - interval '7 days'),
    (select count(*) from public.profiles p where p.created_at > now() - interval '7 days');
end;
$$;

-- ---------- Report queue: one row per reported person ----------

create or replace function public.admin_report_queue(p_status text default 'open')
returns table (user_id uuid, display_name text, level text, report_count bigint, reporter_count bigint,
               reasons text[], last_report_at timestamptz, suspended_until timestamptz, suspension_reason text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.admin_check();
  return query
  select r.reported_id,
         coalesce(p.display_name, '(deleted account)'),
         p.level,
         count(*),
         count(distinct r.reporter_id),
         array_agg(distinct r.reason),
         max(r.created_at),
         s.suspended_until,
         s.reason
  from public.reports r
  left join public.profiles p on p.id = r.reported_id
  left join public.suspensions s on s.user_id = r.reported_id and s.suspended_until > now()
  where r.reported_id is not null
    and (case when p_status = 'done' then r.reviewed_at is not null else r.reviewed_at is null end)
  group by r.reported_id, p.display_name, p.level, s.suspended_until, s.reason
  -- Most serious first: more different reporters, then underage/sexual, then newest.
  order by count(distinct r.reporter_id) desc,
           bool_or(r.reason in ('underage', 'sexual', 'hate')) desc,
           max(r.created_at) desc
  limit 100;
end;
$$;

-- ---------- One person: everything needed to decide ----------

create or replace function public.admin_user(p_user uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  perform public.admin_check();
  select jsonb_build_object(
    'user_id', p_user,
    'display_name', p.display_name,
    'level', p.level,
    'gender', p.gender,
    'women_only', p.women_only,
    'email', u.email,
    'joined_at', coalesce(p.created_at, u.created_at),
    'last_seen_at', p.last_seen_at,
    'is_admin', exists (select 1 from public.admins a where a.user_id = p_user),
    'calls', (select count(*) from public.matches m where p_user in (m.user_a, m.user_b) and m.ended_at is not null),
    'thumbs_up', (select count(*) from public.ratings x where x.rated_id = p_user and x.positive),
    'thumbs_down', (select count(*) from public.ratings x where x.rated_id = p_user and not x.positive),
    'blocked_by', (select count(*) from public.blocks b where b.blocked_id = p_user),
    'reports_made', (select count(*) from public.reports r where r.reporter_id = p_user),
    'suspended_until', (select s.suspended_until from public.suspensions s where s.user_id = p_user and s.suspended_until > now()),
    'suspension_reason', (select s.reason from public.suspensions s where s.user_id = p_user and s.suspended_until > now()),
    'reports', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', r.id,
               'reason', r.reason,
               'details', r.details,
               'created_at', r.created_at,
               'reviewed_at', r.reviewed_at,
               'outcome', r.outcome,
               'reporter_id', r.reporter_id,
               'reporter_name', coalesce(rp.display_name, '(deleted account)'),
               -- How many reports this reporter has made: helps spot people who report everyone.
               'reporter_total', (select count(*) from public.reports z where z.reporter_id = r.reporter_id),
               'where', case when r.group_room_id is not null then 'Group room: ' || coalesce(g.name, '?')
                             when r.match_id is not null then '1:1 call'
                             else 'Other' end,
               'call_minutes', case when m.ended_at is not null
                                    then round(extract(epoch from (m.ended_at - m.created_at)) / 60.0, 1) end)
             order by r.created_at desc)
      from public.reports r
      left join public.profiles rp on rp.id = r.reporter_id
      left join public.group_rooms g on g.id = r.group_room_id
      left join public.matches m on m.id = r.match_id
      where r.reported_id = p_user), '[]'::jsonb),
    'history', coalesce((
      select jsonb_agg(jsonb_build_object('action', a.action, 'note', a.note, 'created_at', a.created_at,
                                          'admin_name', coalesce(ap.display_name, 'admin'))
             order by a.created_at desc)
      from public.admin_actions a
      left join public.profiles ap on ap.id = a.admin_id
      where a.target_user = p_user), '[]'::jsonb)
  ) into v
  from auth.users u
  left join public.profiles p on p.id = u.id
  where u.id = p_user;

  if v is null then
    raise exception 'User not found';
  end if;
  return v;
end;
$$;

-- ---------- Find a person by name or email ----------

create or replace function public.admin_search_users(p_query text)
returns table (user_id uuid, display_name text, level text, email text, open_reports bigint, suspended_until timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  q text := trim(coalesce(p_query, ''));
begin
  perform public.admin_check();
  if char_length(q) < 2 then
    return;
  end if;
  return query
  select u.id, p.display_name, p.level, u.email::text,
         (select count(*) from public.reports r where r.reported_id = u.id and r.reviewed_at is null),
         (select s.suspended_until from public.suspensions s where s.user_id = u.id and s.suspended_until > now())
  from auth.users u
  join public.profiles p on p.id = u.id
  where p.display_name ilike '%' || q || '%' or u.email ilike '%' || q || '%'
  order by p.display_name
  limit 30;
end;
$$;

-- ---------- Decide on a person ----------
-- p_action:
--   dismiss  : reports were not serious; close them (and lift an automatic suspension if p_lift)
--   warn     : close reports and send the person a warning notification
--   suspend  : close reports and pause the account for p_days (1-365)
--   ban      : close reports and pause the account permanently
--   unsuspend: lift the current suspension (reports stay as they are)
create or replace function public.admin_decide(p_user uuid, p_action text, p_days int default null,
                                               p_note text default null, p_lift boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := public.admin_check();
  v_note text := nullif(left(trim(coalesce(p_note, '')), 300), '');
  v_until timestamptz;
begin
  if p_action not in ('dismiss', 'warn', 'suspend', 'ban', 'unsuspend') then
    raise exception 'Unknown action';
  end if;
  if p_user = me then
    raise exception 'You cannot take action on your own account';
  end if;
  if exists (select 1 from public.admins a where a.user_id = p_user) and p_action in ('suspend', 'ban') then
    raise exception 'Remove admin rights before suspending an admin';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user) then
    raise exception 'User not found';
  end if;

  if p_action in ('dismiss', 'warn', 'suspend', 'ban') then
    update public.reports r
    set reviewed_at = now(), reviewed_by = me, outcome = p_action
    where r.reported_id = p_user and r.reviewed_at is null;
  end if;

  if p_action = 'suspend' then
    if p_days is null or p_days < 1 or p_days > 365 then
      raise exception 'Days must be 1 to 365';
    end if;
    v_until := now() + make_interval(days => p_days);
  elsif p_action = 'ban' then
    v_until := timestamptz '2099-12-31 00:00:00+00';
  end if;

  if v_until is not null then
    insert into public.suspensions (user_id, suspended_until, reason, by_admin)
    values (p_user, v_until, coalesce(v_note, case when p_action = 'ban' then 'Banned by a moderator' else 'Suspended by a moderator' end), me)
    on conflict (user_id) do update
      set suspended_until = excluded.suspended_until, reason = excluded.reason,
          by_admin = excluded.by_admin, created_at = now();
    -- Take them out of the queue and out of any group room straight away.
    delete from public.match_queue q where q.user_id = p_user;
    update public.group_members g set removed = true, left_at = coalesce(g.left_at, now())
    where g.user_id = p_user and g.left_at is null;
    update public.group_rooms g set ended_at = now()
    where g.host_id = p_user and g.ended_at is null;
  end if;

  if p_action = 'unsuspend' or (p_action = 'dismiss' and p_lift) then
    delete from public.suspensions s where s.user_id = p_user;
  end if;

  if p_action = 'warn' then
    perform public.push_to_user(
      p_user,
      '⚠️ A warning from SpeakMate',
      coalesce(v_note, 'Other users reported your behaviour. Please be kind and follow the community rules, or your account may be paused.'),
      '/');
  end if;

  insert into public.admin_actions (admin_id, target_user, action, note)
  values (me, p_user,
          case when p_action = 'suspend' then 'suspend_' || p_days || 'd' else p_action end,
          v_note);
end;
$$;

-- ---------- Close a single report (e.g. a false report) without touching the others ----------

create or replace function public.admin_dismiss_report(p_report uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := public.admin_check();
  v_user uuid;
begin
  update public.reports r set reviewed_at = now(), reviewed_by = me, outcome = 'dismiss'
  where r.id = p_report and r.reviewed_at is null
  returning r.reported_id into v_user;
  if found then
    insert into public.admin_actions (admin_id, target_user, action, note)
    values (me, v_user, 'dismiss_one', null);
  end if;
end;
$$;

-- ---------- Suspended people ----------

create or replace function public.admin_suspensions()
returns table (user_id uuid, display_name text, suspended_until timestamptz, reason text,
               automatic boolean, since timestamptz, report_count bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.admin_check();
  return query
  select s.user_id, coalesce(p.display_name, '(deleted account)'), s.suspended_until, s.reason,
         s.by_admin is null, s.created_at,
         (select count(*) from public.reports r where r.reported_id = s.user_id)
  from public.suspensions s
  left join public.profiles p on p.id = s.user_id
  where s.suspended_until > now()
  order by s.created_at desc
  limit 200;
end;
$$;

-- ---------- Group rooms people reported ----------

create or replace function public.admin_rooms()
returns table (room_id uuid, name text, description text, level text, host_id uuid, host_name text,
               hidden boolean, ended boolean, created_at timestamptz, report_count bigint, reasons text[],
               reviewed boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.admin_check();
  return query
  select g.id, g.name, g.description, g.level, g.host_id, coalesce(p.display_name, '(deleted account)'),
         g.hidden, g.ended_at is not null, g.created_at,
         count(x.reporter_id), array_remove(array_agg(distinct x.reason), null),
         exists (select 1 from public.admin_actions a where a.target_room = g.id and a.action in ('room_restore', 'room_close'))
  from public.group_rooms g
  join public.group_room_reports x on x.room_id = g.id
  left join public.profiles p on p.id = g.host_id
  group by g.id, p.display_name
  order by (g.hidden and not exists (select 1 from public.admin_actions a
                                     where a.target_room = g.id and a.action in ('room_restore', 'room_close'))) desc,
           max(x.created_at) desc
  limit 100;
end;
$$;

-- restore: show the room again (reports were wrong). close: end it for everyone.
create or replace function public.admin_room_action(p_room uuid, p_action text, p_note text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := public.admin_check();
  v_room text;
begin
  if p_action not in ('restore', 'close') then
    raise exception 'Unknown action';
  end if;
  if p_action = 'restore' then
    update public.group_rooms g set hidden = false where g.id = p_room returning g.room_name into v_room;
    delete from public.group_room_reports x where x.room_id = p_room;
  else
    update public.group_rooms g set hidden = true, ended_at = coalesce(g.ended_at, now())
    where g.id = p_room returning g.room_name into v_room;
    update public.group_members m set left_at = coalesce(m.left_at, now()) where m.room_id = p_room;
  end if;
  if v_room is null then
    raise exception 'Room not found';
  end if;
  insert into public.admin_actions (admin_id, target_room, action, note)
  values (me, p_room, 'room_' || p_action, nullif(left(trim(coalesce(p_note, '')), 300), ''));
  return v_room; -- LiveKit room name, so the app can end the live call too
end;
$$;

-- ---------- Recent admin actions (audit log) ----------

create or replace function public.admin_log()
returns table (created_at timestamptz, admin_name text, action text, target_user uuid, target_name text,
               room_name text, note text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.admin_check();
  return query
  select a.created_at, coalesce(ap.display_name, 'admin'), a.action, a.target_user, tp.display_name, g.name, a.note
  from public.admin_actions a
  left join public.profiles ap on ap.id = a.admin_id
  left join public.profiles tp on tp.id = a.target_user
  left join public.group_rooms g on g.id = a.target_room
  order by a.created_at desc
  limit 100;
end;
$$;

-- ---------- Permissions ----------

revoke execute on function public.admin_check() from public, anon, authenticated;
revoke execute on function public.is_admin() from public, anon;
revoke execute on function public.admin_overview() from public, anon;
revoke execute on function public.admin_report_queue(text) from public, anon;
revoke execute on function public.admin_user(uuid) from public, anon;
revoke execute on function public.admin_search_users(text) from public, anon;
revoke execute on function public.admin_decide(uuid, text, int, text, boolean) from public, anon;
revoke execute on function public.admin_dismiss_report(uuid) from public, anon;
revoke execute on function public.admin_suspensions() from public, anon;
revoke execute on function public.admin_rooms() from public, anon;
revoke execute on function public.admin_room_action(uuid, text, text) from public, anon;
revoke execute on function public.admin_log() from public, anon;

grant execute on function public.is_admin() to authenticated;
grant execute on function public.admin_overview() to authenticated;
grant execute on function public.admin_report_queue(text) to authenticated;
grant execute on function public.admin_user(uuid) to authenticated;
grant execute on function public.admin_search_users(text) to authenticated;
grant execute on function public.admin_decide(uuid, text, int, text, boolean) to authenticated;
grant execute on function public.admin_dismiss_report(uuid) to authenticated;
grant execute on function public.admin_suspensions() to authenticated;
grant execute on function public.admin_rooms() to authenticated;
grant execute on function public.admin_room_action(uuid, text, text) to authenticated;
grant execute on function public.admin_log() to authenticated;

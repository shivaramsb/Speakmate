-- AI feedback on calls with real people.
-- Only the person who asks is recorded (their own microphone track), only after they
-- turn it on during the call. The audio is deleted as soon as their feedback is made
-- (or when they leave without asking, or at their next recording).

-- Private bucket for the temporary audio files. Only the server (service role) can use it.
insert into storage.buckets (id, name, public, file_size_limit)
values ('call-audio', 'call-audio', false, 52428800)
on conflict (id) do nothing;

-- One recording per person per call. Only the server reads and writes this table.
create table public.call_recordings (
  match_id uuid not null references public.matches (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  egress_id text not null,
  file_path text not null,
  created_at timestamptz not null default now(),
  primary key (match_id, user_id)
);

alter table public.call_recordings enable row level security;
-- No policies: app users cannot read or change it directly.

-- Consent (18+ and terms) and account deletion.
-- Run this once in Supabase: Dashboard > SQL Editor > New query > paste > Run.

-- When the user confirmed they are 18+ and accepted the Terms and Privacy Policy.
alter table public.profiles add column if not exists age_confirmed_at timestamptz;
alter table public.profiles add column if not exists terms_accepted_at timestamptz;

-- Keep reports when an account is deleted (the person is removed, the report stays for safety
-- records), instead of deleting them along with the account.
alter table public.reports alter column reporter_id drop not null;
alter table public.reports alter column reported_id drop not null;
alter table public.reports drop constraint if exists reports_reporter_id_fkey;
alter table public.reports drop constraint if exists reports_reported_id_fkey;
alter table public.reports
  add constraint reports_reporter_id_fkey foreign key (reporter_id)
    references public.profiles (id) on delete set null,
  add constraint reports_reported_id_fkey foreign key (reported_id)
    references public.profiles (id) on delete set null;

-- Everything else (profile, matches, blocks, queue, suspension) is removed automatically when the
-- login is deleted, because those tables cascade from auth.users / profiles.

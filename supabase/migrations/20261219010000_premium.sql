-- Premium subscriptions (bought in Google Play / App Store, managed by RevenueCat).
-- RevenueCat is the source of truth; this table is our copy, refreshed by the
-- revenuecat-webhook and sync-premium Edge Functions.

create table public.premium (
  user_id uuid primary key references auth.users (id) on delete cascade,
  expires_at timestamptz,          -- null = no premium; far future = lifetime
  product_id text,
  updated_at timestamptz not null default now()
);

alter table public.premium enable row level security;

-- Users can see their own premium status; only the server writes it.
create policy "Read own premium" on public.premium
  for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.is_premium(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.premium p where p.user_id = p_user and p.expires_at > now()
  );
$$;

revoke execute on function public.is_premium(uuid) from public, anon, authenticated;
grant execute on function public.is_premium(uuid) to service_role;

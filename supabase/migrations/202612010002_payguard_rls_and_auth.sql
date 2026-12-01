-- PAYGUARD NG — Row Level Security & Auth Profile Hook (Day 2)

-- Automatically create profile when a user signs up in Supabase Auth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Helper: check if current user is an active member of a business
create or replace function public.is_business_member(target_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.business_members bm
    where bm.business_id = target_business_id
      and bm.user_id = auth.uid()
      and bm.status = 'active'
  );
$$;

-- Helper: check if current user has elevated management role in business
create or replace function public.has_business_role(target_business_id uuid, allowed_roles public.staff_role[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.business_members bm
    where bm.business_id = target_business_id
      and bm.user_id = auth.uid()
      and bm.status = 'active'
      and bm.role = any(allowed_roles)
  );
$$;

-- Enable RLS on all tables
alter table public.profiles enable row level security;
alter table public.businesses enable row level security;
alter table public.business_members enable row level security;
alter table public.business_verification_records enable row level security;
alter table public.payment_sources enable row level security;
alter table public.payment_source_credentials enable row level security;
alter table public.bank_connections enable row level security;
alter table public.bank_notifications enable row level security;
alter table public.webhook_events enable row level security;
alter table public.orders enable row level security;
alter table public.transactions enable row level security;
alter table public.verification_attempts enable row level security;
alter table public.verification_evidence enable row level security;
alter table public.transaction_events enable row level security;
alter table public.receipt_uploads enable row level security;
alter table public.receipt_analysis_results enable row level security;
alter table public.reconciliation_records enable row level security;
alter table public.staff_activity_logs enable row level security;
alter table public.notifications enable row level security;
alter table public.subscription_plans enable row level security;
alter table public.subscriptions enable row level security;
alter table public.billing_transactions enable row level security;
alter table public.audit_logs enable row level security;

-- Profiles policies
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select using (id = auth.uid());

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

-- Subscription plans are readable by authenticated users
drop policy if exists subscription_plans_select_authenticated on public.subscription_plans;
create policy subscription_plans_select_authenticated on public.subscription_plans
  for select using (auth.role() = 'authenticated' and is_active = true);

-- Businesses policies
drop policy if exists businesses_select_member on public.businesses;
create policy businesses_select_member on public.businesses
  for select using (owner_id = auth.uid() or public.is_business_member(id));

drop policy if exists businesses_insert_owner on public.businesses;
create policy businesses_insert_owner on public.businesses
  for insert with check (owner_id = auth.uid());

drop policy if exists businesses_update_admin on public.businesses;
create policy businesses_update_admin on public.businesses
  for update using (owner_id = auth.uid() or public.has_business_role(id, array['owner','admin']::public.staff_role[]));

-- Business members policies
drop policy if exists business_members_select on public.business_members;
create policy business_members_select on public.business_members
  for select using (user_id = auth.uid() or public.is_business_member(business_id));

drop policy if exists business_members_manage on public.business_members;
create policy business_members_manage on public.business_members
  for all using (public.has_business_role(business_id, array['owner','admin']::public.staff_role[]))
  with check (public.has_business_role(business_id, array['owner','admin']::public.staff_role[]));

-- payment_source_credentials & webhook_events: no direct client access (service_role / server routes only)
drop policy if exists credentials_deny_client on public.payment_source_credentials;
create policy credentials_deny_client on public.payment_source_credentials
  for all using (false) with check (false);

drop policy if exists webhook_events_deny_client on public.webhook_events;
create policy webhook_events_deny_client on public.webhook_events
  for all using (false) with check (false);

-- Standard business-scoped read policies for active members
do $$
declare
  t text;
begin
  foreach t in array array[
    'business_verification_records',
    'payment_sources',
    'bank_connections',
    'bank_notifications',
    'orders',
    'transactions',
    'verification_attempts',
    'verification_evidence',
    'transaction_events',
    'receipt_uploads',
    'receipt_analysis_results',
    'reconciliation_records',
    'staff_activity_logs',
    'subscriptions',
    'billing_transactions',
    'audit_logs'
  ]
  loop
    execute format('drop policy if exists %I_select_member on public.%I;', t, t);
    execute format(
      'create policy %I_select_member on public.%I for select using (public.is_business_member(business_id));',
      t, t
    );
  end loop;
end $$;

-- Notifications per recipient or business member
drop policy if exists notifications_select_member on public.notifications;
create policy notifications_select_member on public.notifications
  for select using (public.is_business_member(business_id) and (recipient_user_id is null or recipient_user_id = auth.uid()));

drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own on public.notifications
  for update using (public.is_business_member(business_id) and (recipient_user_id is null or recipient_user_id = auth.uid()));

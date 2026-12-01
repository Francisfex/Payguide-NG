-- PAYGUARD NG — Core Multi-Tenant Schema (Day 2)
-- Uses UUIDs, foreign keys, business_id tenancy, and server-enforced constraints.

create extension if not exists pgcrypto;

-- 1. Enums
do $$ begin
  create type public.staff_role as enum ('owner', 'admin', 'manager', 'cashier', 'auditor');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.member_status as enum ('invited', 'active', 'suspended', 'removed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.transaction_status as enum (
    'VERIFIED',
    'PENDING',
    'RECEIPT_SUBMITTED',
    'NOTIFICATION_RECEIVED',
    'UNMATCHED',
    'POSSIBLE_MATCH',
    'MISMATCH',
    'DUPLICATE',
    'FAILED',
    'REVERSED',
    'UNVERIFIED',
    'MANUAL_REVIEW'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.evidence_level as enum ('1', '2', '3', '4', '5');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.order_status as enum ('open', 'matched', 'partially_paid', 'cancelled', 'expired');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.subscription_status as enum ('trialing', 'active', 'past_due', 'cancelled', 'expired');
exception when duplicate_object then null; end $$;

-- Helper function for updated_at timestamps
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 2. Profiles (linked to auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  phone text,
  email text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Businesses
create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete restrict,
  name text not null,
  category text not null,
  business_email text,
  phone text,
  address text,
  city text,
  state text,
  website_or_social text,
  cac_number text,
  receiving_bank_name text,
  receiving_account_number text,
  receiving_account_name text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Business Members (RBAC)
create table if not exists public.business_members (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  invited_email text,
  role public.staff_role not null default 'cashier',
  status public.member_status not null default 'invited',
  invited_by uuid references auth.users(id) on delete set null,
  joined_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint business_members_unique_user unique (business_id, user_id),
  constraint business_members_unique_email unique (business_id, invited_email)
);

-- 5. Business Verification Records
create table if not exists public.business_verification_records (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  verification_type text not null,
  status text not null default 'pending',
  submitted_details jsonb not null default '{}'::jsonb,
  reviewer_notes text,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 6. Payment Sources (System B adapters/channels)
create table if not exists public.payment_sources (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  source_type text not null check (source_type in ('payment_provider', 'bank_api', 'email_ingestion', 'csv_statement', 'receipt_ocr')),
  provider_name text not null,
  display_name text not null,
  account_number_masked text,
  bank_name text,
  evidence_level public.evidence_level not null,
  is_active boolean not null default true,
  connection_status text not null default 'disconnected' check (connection_status in ('connected', 'disconnected', 'expired', 'error', 'pending')),
  last_synced_at timestamptz,
  last_error text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 7. Payment Source Credentials (Server-only / encrypted secrets)
create table if not exists public.payment_source_credentials (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  payment_source_id uuid not null references public.payment_sources(id) on delete cascade,
  encrypted_payload text not null,
  key_version integer not null default 1,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payment_source_credentials_unique_source unique (payment_source_id)
);

-- 8. Bank Connections
create table if not exists public.bank_connections (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  payment_source_id uuid not null references public.payment_sources(id) on delete cascade,
  provider text not null,
  external_account_id text,
  institution_name text,
  account_number_last4 text,
  consent_status text not null default 'pending',
  consent_expires_at timestamptz,
  last_sync_at timestamptz,
  sync_frequency_hint text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 9. Bank Notifications (Email / structured alerts)
create table if not exists public.bank_notifications (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  payment_source_id uuid references public.payment_sources(id) on delete set null,
  email_message_id text,
  dedup_hash text not null,
  sender_address text,
  sender_name text,
  subject text,
  spf_result text,
  dkim_result text,
  dmarc_result text,
  auth_passed boolean not null default false,
  parsing_confidence numeric(4,3) not null default 0.000 check (parsing_confidence >= 0 and parsing_confidence <= 1),
  parsed_payload jsonb not null default '{}'::jsonb,
  raw_metadata jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint bank_notifications_unique_dedup unique (business_id, dedup_hash)
);

-- 10. Webhook Events (Idempotency & replay protection across billing & ingestion)
create table if not exists public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references public.businesses(id) on delete set null,
  provider text not null,
  event_id text not null,
  event_type text,
  signature_valid boolean not null default false,
  payload_hash text not null,
  processing_status text not null default 'received' check (processing_status in ('received', 'processed', 'ignored_duplicate', 'rejected_invalid', 'failed')),
  error_message text,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  constraint webhook_events_unique_provider_event unique (provider, event_id)
);

-- 11. Orders (Expected payments)
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  order_number text not null,
  customer_name text,
  customer_phone text,
  expected_amount numeric(14,2) not null check (expected_amount > 0),
  currency text not null default 'NGN',
  expected_reference text,
  receiving_account_number text,
  status public.order_status not null default 'open',
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint orders_unique_number_per_business unique (business_id, order_number)
);

-- 12. Transactions (Customer-to-merchant incoming payments / claims)
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  payment_source_id uuid references public.payment_sources(id) on delete set null,
  matched_order_id uuid references public.orders(id) on delete set null,
  amount numeric(14,2) not null check (amount > 0),
  currency text not null default 'NGN',
  transaction_reference text,
  external_transaction_id text,
  sender_name text,
  sender_bank text,
  sender_account text,
  receiving_bank text,
  receiving_account text,
  narration text,
  occurred_at timestamptz,
  status public.transaction_status not null default 'PENDING',
  highest_evidence_level public.evidence_level,
  verification_explanation text not null default 'Awaiting authoritative verification evidence.',
  is_duplicate boolean not null default false,
  duplicate_of_transaction_id uuid references public.transactions(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Prevents a single transaction from being matched/settled against multiple orders
  constraint transactions_unique_order_settlement unique (business_id, matched_order_id)
);

-- 13. Verification Attempts
create table if not exists public.verification_attempts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  transaction_id uuid not null references public.transactions(id) on delete cascade,
  payment_source_id uuid references public.payment_sources(id) on delete set null,
  evidence_level public.evidence_level not null,
  outcome text not null,
  reason text not null,
  details jsonb not null default '{}'::jsonb,
  attempted_by uuid references auth.users(id) on delete set null,
  attempted_at timestamptz not null default now()
);

-- 14. Verification Evidence
create table if not exists public.verification_evidence (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  transaction_id uuid not null references public.transactions(id) on delete cascade,
  evidence_level public.evidence_level not null,
  evidence_type text not null,
  is_authoritative boolean not null default false,
  summary text not null,
  raw_reference_id uuid,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 15. Transaction Events (Immutable transition log)
create table if not exists public.transaction_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  transaction_id uuid not null references public.transactions(id) on delete cascade,
  previous_status public.transaction_status,
  new_status public.transaction_status not null,
  evidence_source text not null,
  transaction_reference text,
  reason text not null,
  verification_attempt_id uuid references public.verification_attempts(id) on delete set null,
  evidence_id uuid references public.verification_evidence(id) on delete set null,
  matching_result jsonb not null default '{}'::jsonb,
  actor_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 16. Receipt Uploads
create table if not exists public.receipt_uploads (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  transaction_id uuid references public.transactions(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  storage_path text not null,
  file_name text not null,
  mime_type text not null,
  file_size_bytes integer not null check (file_size_bytes > 0),
  sha256_hash text not null,
  perceptual_hash text,
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 17. Receipt Analysis Results (Supporting evidence only; never approves VERIFIED)
create table if not exists public.receipt_analysis_results (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  receipt_upload_id uuid not null references public.receipt_uploads(id) on delete cascade,
  extracted_amount numeric(14,2),
  extracted_currency text,
  extracted_sender text,
  extracted_receiver text,
  extracted_account_number text,
  extracted_bank text,
  extracted_reference text,
  extracted_date_text text,
  extracted_narration text,
  ocr_confidence numeric(4,3) check (ocr_confidence >= 0 and ocr_confidence <= 1),
  risk_flags jsonb not null default '[]'::jsonb,
  authoritative_approval_allowed boolean not null default false check (authoritative_approval_allowed = false),
  analyzed_at timestamptz not null default now()
);

-- 18. Reconciliation Records (CSV statements & comparisons)
create table if not exists public.reconciliation_records (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  batch_id uuid not null default gen_random_uuid(),
  source_label text not null default 'Merchant-supplied CSV statement',
  is_bank_authenticated boolean not null default false check (is_bank_authenticated = false),
  row_number integer,
  entry_date date,
  amount numeric(14,2),
  direction text check (direction in ('credit', 'debit', 'unknown')),
  transaction_reference text,
  narration text,
  sender_info text,
  balance_after numeric(14,2),
  reconciliation_status text not null check (reconciliation_status in ('matched', 'duplicate', 'mismatch', 'missing_in_system', 'missing_in_statement', 'reversal_suspected')),
  notes text,
  matched_transaction_id uuid references public.transactions(id) on delete set null,
  matched_order_id uuid references public.orders(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 19. Staff Activity Logs
create table if not exists public.staff_activity_logs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  target_type text,
  target_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 20. Notifications (In-app operational alerts)
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  recipient_user_id uuid references auth.users(id) on delete cascade,
  title text not null,
  message text not null,
  severity text not null default 'info' check (severity in ('info', 'warning', 'critical')),
  is_read boolean not null default false,
  related_transaction_id uuid references public.transactions(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 21. Subscription Plans (System A: PayGuard SaaS billing plans)
create table if not exists public.subscription_plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code in ('FREE', 'STARTER', 'BUSINESS', 'PROFESSIONAL', 'ENTERPRISE')),
  name text not null,
  monthly_price_ngn numeric(12,2),
  is_custom_pricing boolean not null default false,
  max_staff integer,
  max_payment_sources integer,
  history_retention_days integer,
  monthly_transaction_cap integer,
  reports_enabled boolean not null default true,
  multi_location_enabled boolean not null default false,
  advanced_integrations_enabled boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 22. Subscriptions (System A: Business plan state)
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  plan_id uuid not null references public.subscription_plans(id) on delete restrict,
  status public.subscription_status not null default 'active',
  billing_cycle text not null default 'monthly',
  current_period_start timestamptz not null default now(),
  current_period_end timestamptz,
  grace_period_ends_at timestamptz,
  cancel_at_period_end boolean not null default false,
  flutterwave_subscription_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint subscriptions_unique_business unique (business_id)
);

-- 23. Billing Transactions (System A: Flutterwave billing ledger)
create table if not exists public.billing_transactions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  subscription_id uuid references public.subscriptions(id) on delete set null,
  plan_id uuid references public.subscription_plans(id) on delete set null,
  tx_ref text not null unique,
  flutterwave_tx_id text,
  amount_ngn numeric(12,2) not null check (amount_ngn >= 0),
  currency text not null default 'NGN',
  status text not null default 'pending' check (status in ('pending', 'successful', 'failed', 'cancelled', 'refunded')),
  verified_on_server boolean not null default false,
  verified_at timestamptz,
  raw_verification_summary jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 24. Audit Logs (System-wide security & compliance trail)
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references public.businesses(id) on delete set null,
  actor_id uuid references auth.users(id) on delete set null,
  category text not null,
  action text not null,
  resource_type text,
  resource_id text,
  ip_address inet,
  user_agent text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Useful indexes for multi-tenant queries
create index if not exists idx_business_members_user on public.business_members(user_id);
create index if not exists idx_business_members_business on public.business_members(business_id);
create index if not exists idx_payment_sources_business on public.payment_sources(business_id);
create index if not exists idx_orders_business_status on public.orders(business_id, status);
create index if not exists idx_transactions_business_created on public.transactions(business_id, created_at desc);
create index if not exists idx_transactions_business_status on public.transactions(business_id, status);
create index if not exists idx_transaction_events_tx on public.transaction_events(transaction_id, created_at);
create index if not exists idx_receipt_uploads_sha256 on public.receipt_uploads(business_id, sha256_hash);
create index if not exists idx_billing_tx_business on public.billing_transactions(business_id, created_at desc);

-- Seed initial configurable subscription plans (System A)
insert into public.subscription_plans (
  code, name, monthly_price_ngn, is_custom_pricing, max_staff, max_payment_sources,
  history_retention_days, monthly_transaction_cap, reports_enabled, multi_location_enabled, advanced_integrations_enabled
) values
  ('FREE', 'Free', 0, false, 2, 1, 7, 100, false, false, false),
  ('STARTER', 'Starter', 3000, false, 5, 2, 30, 1000, true, false, false),
  ('BUSINESS', 'Business', 7500, false, 15, 5, 90, 5000, true, true, false),
  ('PROFESSIONAL', 'Professional', 15000, false, 50, 15, 365, 25000, true, true, true),
  ('ENTERPRISE', 'Enterprise', null, true, null, null, null, null, true, true, true)
on conflict (code) do nothing;

-- Attach updated_at triggers
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'profiles', 'businesses', 'business_members', 'business_verification_records',
    'payment_sources', 'payment_source_credentials', 'bank_connections',
    'orders', 'transactions', 'subscription_plans', 'subscriptions', 'billing_transactions'
  ]
  loop
    execute format('drop trigger if exists trg_%I_updated_at on public.%I;', tbl, tbl);
    execute format(
      'create trigger trg_%I_updated_at before update on public.%I for each row execute function public.set_updated_at();',
      tbl, tbl
    );
  end loop;
end $$;

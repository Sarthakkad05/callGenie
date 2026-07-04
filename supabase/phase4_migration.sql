-- ============================================================
-- Phase 4 Migration: Multi-tenant SaaS + NextAuth
-- Run this in Supabase SQL Editor
-- ============================================================

-- 1. businesses table
create table if not exists businesses (
  id                    uuid primary key default gen_random_uuid(),
  name                  text not null,
  type                  text,
  owner_email           text unique not null,
  twilio_account_sid    text,
  twilio_auth_token     text,
  twilio_phone_number   text unique,
  agent_name            text default 'Aria',
  agent_voice           text default 'alloy',
  agent_instructions    text,
  onboarding_complete   boolean default false,
  onboarding_step       int default 1,
  created_at            timestamptz default now(),
  updated_at            timestamptz default now()
);

-- 2. Add business_id to all existing tables
alter table documents
  add column if not exists business_id uuid references businesses(id) on delete cascade;

alter table customers
  add column if not exists business_id uuid references businesses(id) on delete cascade;

alter table appointments
  add column if not exists business_id uuid references businesses(id) on delete cascade;

alter table call_transcripts
  add column if not exists business_id uuid references businesses(id) on delete cascade;

alter table analytics_events
  add column if not exists business_id uuid references businesses(id) on delete cascade;

alter table sessions
  add column if not exists business_id uuid references businesses(id) on delete cascade;

-- 3. Indexes for business_id lookups
create index if not exists idx_documents_business
  on documents(business_id);
create index if not exists idx_customers_business
  on customers(business_id);
create index if not exists idx_appointments_business
  on appointments(business_id);
create index if not exists idx_call_transcripts_business
  on call_transcripts(business_id);
create index if not exists idx_analytics_business
  on analytics_events(business_id);
create index if not exists idx_sessions_business
  on sessions(business_id);

-- 4. Index for phone number lookup (used in webhook routing)
create index if not exists idx_businesses_phone
  on businesses(twilio_phone_number);

-- ============================================================
-- NextAuth Adapter Tables (@auth/supabase-adapter)
-- ============================================================

create table if not exists users (
  id uuid not null default gen_random_uuid(),
  name text,
  email text,
  "emailVerified" timestamp with time zone,
  image text,
  constraint users_pkey primary key (id),
  constraint users_email_key unique (email)
);

create table if not exists accounts (
  id uuid not null default gen_random_uuid(),
  "userId" uuid not null,
  type text not null,
  provider text not null,
  "providerAccountId" text not null,
  refresh_token text,
  access_token text,
  expires_at bigint,
  token_type text,
  scope text,
  id_token text,
  session_state text,
  oauth_token_secret text,
  oauth_token text,
  constraint accounts_pkey primary key (id),
  constraint accounts_provider_providerAccountId_key unique (provider, "providerAccountId"),
  constraint accounts_userId_fkey foreign key ("userId") references users (id) on update cascade on delete cascade
);

create table if not exists sessions (
  -- Warning: 'sessions' table already exists in this project for call sessions!
  -- The NextAuth adapter creates 'sessions' by default.
  -- To avoid conflict, NextAuth will use a different schema (next_auth) or we need to rename.
  -- By default @auth/supabase-adapter creates tables in the `public` schema.
  -- ACTUALLY, the existing sessions table has id TEXT. NextAuth needs id UUID.
  -- Let's rename the NextAuth table or change the adapter config, OR since we don't control the adapter easily, 
  -- wait, @auth/supabase-adapter uses 'next_auth' schema by default! 
  -- https://authjs.dev/getting-started/adapters/supabase
  -- It requires creating a 'next_auth' schema and functions.
  -- Let's stick to the official schema creation for @auth/supabase-adapter.
);

-- Let's provide the official @auth/supabase-adapter schema setup
-- https://authjs.dev/getting-started/adapters/supabase

create schema if not exists next_auth;

create table if not exists next_auth.users (
  id uuid not null default gen_random_uuid(),
  name text,
  email text,
  "emailVerified" timestamp with time zone,
  image text,
  constraint users_pkey primary key (id),
  constraint email_unique unique (email)
);

create table if not exists next_auth.accounts (
  id uuid not null default gen_random_uuid(),
  "userId" uuid not null,
  type text not null,
  provider text not null,
  "providerAccountId" text not null,
  refresh_token text,
  access_token text,
  expires_at bigint,
  token_type text,
  scope text,
  id_token text,
  session_state text,
  oauth_token_secret text,
  oauth_token text,
  constraint accounts_pkey primary key (id),
  constraint provider_unique unique (provider, "providerAccountId"),
  constraint accounts_userId_fkey foreign key ("userId") references next_auth.users (id) on update cascade on delete cascade
);

create table if not exists next_auth.sessions (
  id uuid not null default gen_random_uuid(),
  expires timestamp with time zone not null,
  "sessionToken" text not null,
  "userId" uuid not null,
  constraint sessions_pkey primary key (id),
  constraint sessionToken_unique unique ("sessionToken"),
  constraint sessions_userId_fkey foreign key ("userId") references next_auth.users (id) on update cascade on delete cascade
);

create table if not exists next_auth.verification_tokens (
  identifier text,
  token text,
  expires timestamp with time zone not null,
  constraint verification_tokens_pkey primary key (token),
  constraint token_unique unique (token),
  constraint identifier_token_unique unique (identifier, token)
);

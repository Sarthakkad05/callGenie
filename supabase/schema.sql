-- ============================================================
-- CallGenie AI Business Call Agent — Supabase Schema
-- Run this in the Supabase SQL editor before first use
-- ============================================================

-- Enable pgvector extension
create extension if not exists vector;

-- ============================================================
-- Documents table (RAG knowledge base)
-- ============================================================
create table if not exists documents (
  id           uuid primary key default gen_random_uuid(),
  content      text not null,
  metadata     jsonb default '{}',
  embedding    vector(1536),
  created_at   timestamptz default now()
);

-- IVFFlat index for cosine similarity search
create index if not exists documents_embedding_idx
  on documents using ivfflat (embedding vector_cosine_ops)
  with (lists = 100);

-- ============================================================
-- Sessions table
-- ============================================================
create table if not exists sessions (
  id            uuid primary key default gen_random_uuid(),
  session_id    text unique not null,
  summary       text,
  message_count int default 0,
  created_at    timestamptz default now(),
  last_active   timestamptz default now()
);

-- ============================================================
-- Call logs table
-- ============================================================
create table if not exists call_logs (
  id           uuid primary key default gen_random_uuid(),
  session_id   text not null,
  role         text not null,        -- 'user' | 'assistant' | 'tool'
  content      text not null,
  tool_name    text,                 -- populated when role = 'tool'
  tool_args    jsonb,
  tool_result  jsonb,
  created_at   timestamptz default now()
);

create index if not exists call_logs_session_id_idx on call_logs (session_id);

-- ============================================================
-- Appointments table (written by bookAppointment tool)
-- ============================================================
create table if not exists appointments (
  id                  uuid primary key default gen_random_uuid(),
  confirmation_number text unique not null,
  customer_name       text not null,
  customer_phone      text,
  service             text not null,
  appointment_date    text not null,
  appointment_time    text not null,
  session_id          text,
  created_at          timestamptz default now()
);

-- ============================================================
-- match_documents function (used by SupabaseVectorStore)
-- ============================================================
create or replace function match_documents (
  query_embedding vector(1536),
  match_count     int default 6,
  filter          jsonb default '{}',
  p_business_id   uuid default null
)
returns table (
  id         uuid,
  content    text,
  metadata   jsonb,
  similarity float
)
language plpgsql
as $$
begin
  return query
  select
    documents.id,
    documents.content,
    documents.metadata,
    1 - (documents.embedding <=> query_embedding) as similarity
  from documents
  where
    (p_business_id is null or documents.business_id = p_business_id)
    and (filter = '{}' or documents.metadata @> filter)
  order by documents.embedding <=> query_embedding
  limit match_count;
end;
$$;

-- ============================================================
-- Phase 3 additions
-- ============================================================

-- Add calendar_event_id to appointments (safe to run multiple times)
alter table appointments
  add column if not exists calendar_event_id text;

-- ============================================================
-- Customers table
-- ============================================================
create table if not exists customers (
  id                uuid primary key default gen_random_uuid(),
  name              text not null,
  email             text unique,
  phone             text unique,
  preferred_service text,
  notes             text,
  last_visit        timestamptz,
  created_at        timestamptz default now(),
  updated_at        timestamptz default now()
);
create index if not exists customers_phone_idx on customers (phone);
create index if not exists customers_email_idx on customers (email);

-- 10 realistic seed customers
insert into customers (name, email, phone, preferred_service, notes, last_visit)
values
  ('Priya Sharma',  'priya@example.com',  '+919876543210', 'Standard Appointment',  'Prefers morning slots',          now() - interval '14 days'),
  ('Rahul Mehta',   'rahul@example.com',  '+919765432109', 'Premium Package',        'Has lower back concerns',        now() - interval '30 days'),
  ('Ananya Patel',  'ananya@example.com', '+919654321098', 'Wellness Review',        'New client referral',            now() - interval '7 days'),
  ('Vikram Singh',  'vikram@example.com', '+919543210987', 'Express Check-In',       'Very punctual',                  now() - interval '60 days'),
  ('Meera Nair',    'meera@example.com',  '+919432109876', 'Initial Consultation',   'First time client',              now()),
  ('Arjun Reddy',   'arjun@example.com',  '+919321098765', 'Group Session',          'Books with spouse',              now() - interval '21 days'),
  ('Kavya Iyer',    'kavya@example.com',  '+919210987654', 'Standard Appointment',   'Allergic to latex',              now() - interval '10 days'),
  ('Rohan Gupta',   'rohan@example.com',  '+919109876543', 'Premium Package',        'Requires wheelchair access',     now() - interval '45 days'),
  ('Sneha Joshi',   'sneha@example.com',  '+918998765432', 'Wellness Review',        'Referred by Dr. Kapoor',         now() - interval '5 days'),
  ('Aditya Kumar',  'aditya@example.com', '+918887654321', 'Express Check-In',       'Corporate account',              now() - interval '3 days')
on conflict do nothing;

-- ============================================================
-- Call transcripts table
-- ============================================================
create table if not exists call_transcripts (
  id               uuid primary key default gen_random_uuid(),
  session_id       text not null,
  call_sid         text,
  turns            jsonb not null default '[]',
  intent_log       jsonb not null default '[]',
  duration_seconds int,
  resolved         boolean default false,
  created_at       timestamptz default now()
);
create index if not exists call_transcripts_session_idx   on call_transcripts (session_id);
create index if not exists call_transcripts_created_idx   on call_transcripts (created_at desc);

-- ============================================================
-- Analytics events table
-- ============================================================
create table if not exists analytics_events (
  id          uuid primary key default gen_random_uuid(),
  session_id  text,
  event_type  text not null,
  intent      text,
  tool_name   text,
  metadata    jsonb default '{}',
  created_at  timestamptz default now()
);
create index if not exists analytics_events_type_idx    on analytics_events (event_type);
create index if not exists analytics_events_created_idx on analytics_events (created_at desc);

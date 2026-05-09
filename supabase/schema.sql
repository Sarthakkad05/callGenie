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
  match_count     int default 4,
  filter          jsonb default '{}'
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
  where documents.metadata @> filter
  order by documents.embedding <=> query_embedding
  limit match_count;
end;
$$;

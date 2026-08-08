-- ============================================================
-- Fix: match_documents — filter by business_id column
-- Run this in the Supabase SQL Editor:
-- https://supabase.com/dashboard/project/hmevdakgcixmioijwndw/sql/new
-- ============================================================

-- Drop the old function (it had wrong filter logic)
drop function if exists match_documents(vector, int, jsonb);

-- Create fixed version with optional p_business_id parameter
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
    -- Filter by business_id column directly (not metadata jsonb)
    (p_business_id is null or documents.business_id = p_business_id)
    -- Keep legacy metadata filter support (optional)
    and (filter = '{}' or documents.metadata @> filter)
  order by documents.embedding <=> query_embedding
  limit match_count;
end;
$$;

-- Grant execute permission to all roles
grant execute on function match_documents(vector, int, jsonb, uuid) to authenticated, anon, service_role;

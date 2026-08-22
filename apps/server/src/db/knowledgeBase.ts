import { supabase } from "./supabase.js";

export interface KnowledgeBaseSearchResult {
  id?: string;
  content: string;
  similarity?: number;
}

/**
 * Vector similarity search using Supabase pgvector RPC
 */
export async function searchKnowledgeBaseDocuments(
  businessId: string,
  queryEmbedding: number[],
  matchCount: number = 3
): Promise<KnowledgeBaseSearchResult[]> {
  try {
    const { data: results, error } = await supabase.rpc("match_documents", {
      query_embedding: queryEmbedding,
      match_count: matchCount,
      filter: {},
      p_business_id: businessId,
    });

    if (error) {
      throw new Error(error.message);
    }

    return (results as KnowledgeBaseSearchResult[]) ?? [];
  } catch (err) {
    // If RPC with p_business_id is unavailable, query documents table directly
    const { data, error } = await supabase
      .from("documents")
      .select("id, content")
      .or(`business_id.eq.${businessId},business_id.is.null`)
      .limit(matchCount);

    if (error) throw error;
    return (data as KnowledgeBaseSearchResult[]) ?? [];
  }
}

/**
 * Keyword text search across document contents (BM25 / ILIKE matching)
 */
export async function searchKnowledgeBaseKeywords(
  businessId: string,
  query: string,
  matchCount: number = 3
): Promise<KnowledgeBaseSearchResult[]> {
  try {
    // Clean and split terms for keyword matching
    const terms = query
      .replace(/[^\w\s]/gi, " ")
      .split(/\s+/)
      .filter((t) => t.length > 2)
      .slice(0, 4);

    if (terms.length === 0) return [];

    let queryBuilder = supabase
      .from("documents")
      .select("id, content")
      .or(`business_id.eq.${businessId},business_id.is.null`);

    // Match any term in content
    const orFilter = terms.map((term) => `content.ilike.%${term}%`).join(",");
    queryBuilder = queryBuilder.or(orFilter);

    const { data, error } = await queryBuilder.limit(matchCount);
    if (error) return [];
    return (data as KnowledgeBaseSearchResult[]) ?? [];
  } catch {
    return [];
  }
}

import OpenAI from "openai";
import { searchKnowledgeBaseDocuments, searchKnowledgeBaseKeywords, type KnowledgeBaseSearchResult } from "../db/knowledgeBase.js";
import { config } from "../config/index.js";
import { createLogger } from "../logger.js";

const log = createLogger("TOOL");

// ============================================================
// searchKnowledgeBase — Hybrid RAG (Vector + Keyword BM25)
// ============================================================

export interface SearchKnowledgeBaseInput {
  query: string;
}

export const searchKnowledgeBaseDefinition = {
  type: "function" as const,
  name: "search_knowledge_base",
  description:
    "Search the business knowledge base for information about services, pricing, " +
    "policies, room rates, FAQs, and business hours. Call this whenever the customer asks about " +
    "the business, its offerings, policies, room rates, or any factual question.",
  parameters: {
    type: "object",
    properties: {
      query: {
        type: "string",
        description: "The search query to find relevant information",
      },
    },
    required: ["query"],
  },
};

// Singleton OpenAI client for embeddings
const openaiClient = new OpenAI({ apiKey: config.OPENAI_API_KEY });

// LRU Embedding cache to avoid embedding API roundtrips on repeated query terms
const embeddingCache = new Map<string, { embedding: number[]; ts: number }>();
const MAX_CACHE_ENTRIES = 200;

export async function searchKnowledgeBase(args: SearchKnowledgeBaseInput, businessId: string): Promise<string> {
  const toolLog = log.child({ tool: "search_knowledge_base", businessId });
  const startRagMs = Date.now();
  toolLog.info("Searching knowledge base (Hybrid Search)", { query: args.query });

  try {
    const normalizedQuery = args.query.trim().toLowerCase();
    let queryEmbedding: number[] | undefined = undefined;
    let embeddingMs = 0;

    const cached = embeddingCache.get(normalizedQuery);
    if (cached) {
      queryEmbedding = cached.embedding;
      toolLog.info("Embedding cache hit", { query: args.query });
    } else {
      const startEmbedMs = Date.now();
      const embeddingResponse = await openaiClient.embeddings.create({
        model: "text-embedding-3-small",
        input: args.query,
      });

      queryEmbedding = embeddingResponse.data[0]?.embedding;
      embeddingMs = Date.now() - startEmbedMs;

      if (queryEmbedding) {
        if (embeddingCache.size >= MAX_CACHE_ENTRIES) {
          const oldestKey = embeddingCache.keys().next().value;
          if (oldestKey) embeddingCache.delete(oldestKey);
        }
        embeddingCache.set(normalizedQuery, { embedding: queryEmbedding, ts: Date.now() });
      }
    }

    if (!queryEmbedding) {
      throw new Error("No embedding returned from OpenAI");
    }

    // Parallel execution: Vector search + Keyword BM25 search
    const startSearchMs = Date.now();
    const [vectorResults, keywordResults] = await Promise.all([
      searchKnowledgeBaseDocuments(businessId, queryEmbedding, 4),
      searchKnowledgeBaseKeywords(businessId, args.query, 4),
    ]);
    const searchLatencyMs = Date.now() - startSearchMs;

    // ── Reciprocal Rank Fusion (RRF) Re-ranking ──────────────
    const RRF_K = 60;
    const scores = new Map<string, { doc: KnowledgeBaseSearchResult; score: number }>();

    vectorResults.forEach((doc, rank) => {
      const key = doc.content.slice(0, 100);
      const prev = scores.get(key)?.score || 0;
      scores.set(key, { doc, score: prev + 1 / (RRF_K + rank + 1) });
    });

    keywordResults.forEach((doc, rank) => {
      const key = doc.content.slice(0, 100);
      const prev = scores.get(key)?.score || 0;
      scores.set(key, { doc, score: prev + 1 / (RRF_K + rank + 1) });
    });

    const rankedDocs = Array.from(scores.values())
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map((item) => item.doc);

    if (rankedDocs.length === 0) {
      toolLog.info("No RAG results found", { totalRagMs: Date.now() - startRagMs });
      return JSON.stringify({ results: "", found: false });
    }

    // Join top ranked content blocks
    const formattedContent = rankedDocs.map((r) => r.content).join("\n\n---\n\n");
    const totalRagMs = Date.now() - startRagMs;

    toolLog.info("Hybrid RAG search successful", {
      vectorMatches: vectorResults.length,
      keywordMatches: keywordResults.length,
      finalRanked: rankedDocs.length,
      embeddingMs,
      searchLatencyMs,
      totalRagMs,
    });

    return JSON.stringify({ results: formattedContent, found: true });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    toolLog.error("Hybrid search failed", { error: errorMessage });
    return JSON.stringify({ results: "", found: false, error: "Search failed" });
  }
}

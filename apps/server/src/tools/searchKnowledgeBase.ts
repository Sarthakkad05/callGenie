import OpenAI from "openai";
import { supabase } from "../db/supabase.js";
import { config } from "../config/index.js";

// ============================================================
// searchKnowledgeBase — RAG tool using OpenAI SDK + Supabase
// Replaces LangChain ragChain as a Realtime API function tool
// ============================================================

export interface SearchKnowledgeBaseInput {
  query: string;
}

export const searchKnowledgeBaseDefinition = {
  type: "function" as const,
  name: "search_knowledge_base",
  description:
    "Search the business knowledge base for information about services, pricing, " +
    "policies, FAQs, and business hours. Call this whenever the customer asks about " +
    "the business, its offerings, policies, or any factual question.",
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

export async function searchKnowledgeBase(args: SearchKnowledgeBaseInput, businessId: string): Promise<string> {
  console.log(
    `\x1b[36m[TOOL] search_knowledge_base | query: "${args.query}"\x1b[0m`
  );

  try {
    // Generate embedding using OpenAI SDK directly — zero LangChain dependency
    const embeddingResponse = await openaiClient.embeddings.create({
      model: "text-embedding-3-small",
      input: args.query,
    });

    const queryEmbedding = embeddingResponse.data[0]?.embedding;
    if (!queryEmbedding) {
      throw new Error("No embedding returned from OpenAI");
    }

    // Call Supabase match_documents RPC (pgvector similarity search)
    // p_business_id filters by the business_id column directly
    const { data: results, error } = await supabase.rpc("match_documents", {
      query_embedding: queryEmbedding,
      match_count: 6,
      filter: {},
      p_business_id: businessId,
    });

    if (error) {
      console.error("[TOOL] search_knowledge_base Supabase RPC error:", error.message);
      return JSON.stringify({ results: "", found: false, error: "Search failed" });
    }

    if (!results || results.length === 0) {
      console.log(`\x1b[36m[TOOL] search_knowledge_base | No results found\x1b[0m`);
      return JSON.stringify({ results: "", found: false });
    }

    // Join the content of matched documents
    const formattedContent = (results as Array<{ content: string }>)
      .map((r) => r.content)
      .join("\n\n---\n\n");

    console.log(
      `\x1b[36m[TOOL] search_knowledge_base | Found ${results.length} chunks\x1b[0m`
    );
    return JSON.stringify({ results: formattedContent, found: true });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    console.error("[TOOL] search_knowledge_base error:", errorMessage);
    return JSON.stringify({ results: "", found: false, error: "Search failed" });
  }
}

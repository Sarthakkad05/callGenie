import { createClient } from "@supabase/supabase-js";
import { SupabaseVectorStore } from "@langchain/community/vectorstores/supabase";
import { OpenAIEmbeddings } from "@langchain/openai";
import { config } from "../config/index.js";

// ============================================================
// Supabase client singleton (service-role key for full access)
// ============================================================
export const supabase = createClient(
  config.SUPABASE_URL,
  config.SUPABASE_SERVICE_ROLE_KEY
);

// ============================================================
// SupabaseVectorStore factory
// ============================================================
export function getVectorStore(): SupabaseVectorStore {
  const embeddings = new OpenAIEmbeddings({
    openAIApiKey: config.OPENAI_API_KEY,
    modelName: "text-embedding-3-small",
  });

  return new SupabaseVectorStore(embeddings, {
    client: supabase,
    tableName: "documents",
    queryName: "match_documents",
  });
}

import { createClient } from "@supabase/supabase-js";
import { config } from "../config/index.js";
import ws from "ws";

// ============================================================
// Supabase client singleton (service-role key for full access)
// LangChain removed — embeddings handled by raw OpenAI SDK
// in searchKnowledgeBase tool and server.ts reseed route.
// ============================================================

export const supabase = createClient(
  config.SUPABASE_URL,
  config.SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: {
      persistSession: false,
    },
    realtime: {
      transport: ws as any,
    },
  }
);

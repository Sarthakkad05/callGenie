import { RetrievalQAChain } from "langchain/chains";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import type { VectorStore } from "@langchain/core/vectorstores";
import { FAQ_PROMPT } from "../agent/prompts.js";

// ============================================================
// RAG chain — used for faq / unknown intents
// ============================================================

/**
 * Creates a RetrievalQAChain that queries the Supabase vector store
 * and answers questions using retrieved knowledge base chunks.
 *
 * k=4 → retrieve top 4 most similar chunks per query.
 */
export function createRagChain(
  llm: BaseChatModel,
  vectorStore: VectorStore
): RetrievalQAChain {
  const retriever = vectorStore.asRetriever({ k: 4 });

  const chain = RetrievalQAChain.fromLLM(llm, retriever, {
    returnSourceDocuments: false,
    inputKey: "query",
  });

  return chain;
}

/**
 * Run the RAG chain and return a string response.
 */
export async function runRagChain(
  chain: RetrievalQAChain,
  userMessage: string,
  chatHistory: string = ""
): Promise<string> {
  const query = chatHistory
    ? `${FAQ_PROMPT}\n\nConversation so far:\n${chatHistory}\n\nCurrent question: ${userMessage}`
    : `${FAQ_PROMPT}\n\n${userMessage}`;

  const result = await chain.call({ query });
  const text = (result["text"] as string | undefined) ?? "";
  return text;
}

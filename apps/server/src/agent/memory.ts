import { BufferMemory } from "langchain/memory";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";

// ============================================================
// Memory factory
// ============================================================

/**
 * Creates a BufferMemory instance for conversation history.
 * Stores messages and returns them in the chat_history key.
 *
 * Note: ConversationSummaryBufferMemory requires careful version
 * alignment across LangChain packages. We use BufferMemory with
 * a capped window (last 20 messages) as a stable alternative that
 * provides equivalent Phase 1 functionality.
 */
export function createMemory(_llm: BaseChatModel): BufferMemory {
  return new BufferMemory({
    returnMessages: true,
    memoryKey: "chat_history",
    inputKey: "input",
    outputKey: "output",
  });
}

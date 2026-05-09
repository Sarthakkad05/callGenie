import { initializeAgentExecutorWithOptions } from "langchain/agents";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import type { StructuredTool } from "@langchain/core/tools";
import type { BufferMemory } from "langchain/memory";
import type { AgentExecutor } from "langchain/agents";
import { buildSystemPrompt, FALLBACK_PROMPT, LOOKUP_PROMPT } from "../agent/prompts.js";

// ============================================================
// General chain — used for lookup / followup / fallback intents
// ============================================================

/**
 * Creates an OpenAI-functions agent executor with all four tools.
 * Used for account lookups, follow-up messages, and fallback responses.
 */
export async function createGeneralChain(
  llm: BaseChatModel,
  tools: StructuredTool[],
  memory: BufferMemory
): Promise<AgentExecutor> {
  const executor = await initializeAgentExecutorWithOptions(tools, llm, {
    agentType: "openai-functions",
    memory,
    agentArgs: {
      prefix: `${buildSystemPrompt()}\n\n${LOOKUP_PROMPT}\n\n${FALLBACK_PROMPT}`,
    },
    verbose: false,
    handleParsingErrors: true,
  });

  return executor;
}

/**
 * Run the general chain and return a response string.
 */
export async function runGeneralChain(
  executor: AgentExecutor,
  userMessage: string
): Promise<string> {
  const result = await executor.call({ input: userMessage });
  return (result["output"] as string | undefined) ?? "";
}

import { initializeAgentExecutorWithOptions } from "langchain/agents";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import type { StructuredTool } from "@langchain/core/tools";
import type { BufferMemory } from "langchain/memory";
import type { AgentExecutor } from "langchain/agents";
import { buildSystemPrompt, BOOKING_PROMPT } from "../agent/prompts.js";

// ============================================================
// Booking chain — used for booking / availability intents
// ============================================================

/**
 * Creates an OpenAI-functions agent executor specialized for
 * booking flows. Includes checkAvailability + bookAppointment tools.
 */
export async function createBookingChain(
  llm: BaseChatModel,
  tools: StructuredTool[],
  memory: BufferMemory
): Promise<AgentExecutor> {
  // Filter to only booking-relevant tools
  const bookingTools = tools.filter((t) =>
    ["checkAvailability", "bookAppointment"].includes(t.name)
  );

  const executor = await initializeAgentExecutorWithOptions(
    bookingTools,
    llm,
    {
      agentType: "openai-functions",
      memory,
      agentArgs: {
        prefix: `${buildSystemPrompt()}\n\n${BOOKING_PROMPT}`,
      },
      verbose: false,
      handleParsingErrors: true,
    }
  );

  return executor;
}

/**
 * Run the booking chain and return a response string.
 */
export async function runBookingChain(
  executor: AgentExecutor,
  userMessage: string
): Promise<string> {
  const result = await executor.call({ input: userMessage });
  return (result["output"] as string | undefined) ?? "";
}

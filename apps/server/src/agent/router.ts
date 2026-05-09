import { ChatOpenAI } from "@langchain/openai";
import type { IntentType } from "@ai-call-agent/shared";
import { config } from "../config/index.js";

// ============================================================
// Intent router — classifies user messages before chain routing
// ============================================================

const INTENT_SYSTEM_PROMPT = `You are an intent classification system.
Classify the user message into exactly ONE of these categories:

- booking     → user wants to book, schedule, or make an appointment
- availability → user wants to know what time slots are open
- lookup      → user wants to find their account, history, or profile
- followup    → user wants to send or request a follow-up message
- faq         → user has a general question about the business (hours, services, pricing, policies)
- unknown     → the message doesn't fit any category above

Respond with ONLY the single lowercase category word. No punctuation, no explanation.`;

let routerLlm: ChatOpenAI | null = null;

function getRouterLlm(): ChatOpenAI {
  if (!routerLlm) {
    // Always use gpt-4o-mini for routing — cheap and fast
    routerLlm = new ChatOpenAI({
      openAIApiKey: config.OPENAI_API_KEY,
      modelName: "gpt-4o-mini",
      temperature: 0,
      maxTokens: 10,
    });
  }
  return routerLlm;
}

const VALID_INTENTS = new Set<IntentType>([
  "booking",
  "availability",
  "lookup",
  "followup",
  "faq",
  "unknown",
]);

/**
 * Detect the intent of a user message.
 * Uses a fast, cheap gpt-4o-mini call with temp=0.
 * Always returns a valid IntentType (defaults to "unknown").
 */
export async function detectIntent(userMessage: string): Promise<IntentType> {
  const llm = getRouterLlm();

  const response = await llm.invoke([
    { role: "system", content: INTENT_SYSTEM_PROMPT },
    { role: "user", content: userMessage },
  ]);

  const raw =
    typeof response.content === "string"
      ? response.content.trim().toLowerCase()
      : "unknown";

  const intent = VALID_INTENTS.has(raw as IntentType)
    ? (raw as IntentType)
    : "unknown";

  return intent;
}

import type { Business } from "../db/businesses.js";

// ============================================================
// voice/promptBuilder.ts — Agent System Instructions Factory
//
// Encapsulates the logic for building dynamic system prompts
// for the AI agent, combining static safety guidelines with
// business-specific rules.
// ============================================================

const CORE_GUIDELINES = `
Guidelines:
- Be warm, concise, and professional at all times
- ALWAYS call search_knowledge_base before answering any question about the
  business, its services, pricing, hours, or policies — never guess
- Always confirm details with the customer before booking an appointment
- Always call checkAvailability before calling bookAppointment
- Never fabricate information — use your tools to get facts
- After completing an action, clearly summarize what was done
- If a request is outside your capabilities, say so politely and offer alternatives
- Keep responses concise — this is a phone call, not a chat; avoid long monologues
- Speak naturally, as if in a real phone conversation
`.trim();

/**
 * Builds the comprehensive system prompt for the OpenAI Realtime Session.
 * Merges business-specific instructions with the core guidelines.
 */
export function buildSystemPrompt(business: Business): string {
  const defaultPersona = `You are ${business.agent_name}, a professional AI business assistant handling phone calls.\nYou help customers with appointments, account lookups, availability checks, follow-up messages, and business questions.`;

  const persona = business.agent_instructions || defaultPersona;

  return `
${persona}

${CORE_GUIDELINES}
  `.trim();
}

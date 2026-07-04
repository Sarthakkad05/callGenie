import { toolDefinitions } from "../tools/index.js";
import { config } from "../config/index.js";

import { Business } from "../db/businesses.js";

// ============================================================
// sessionConfig — builds the GPT-4o Realtime GA session payload
// GA API schema: audio nested under audio.input / audio.output
// modalities → output_modalities
// ============================================================

export function buildSessionConfig(business: Business): object {
  const defaultInstructions = `
You are ${business.agent_name}, a professional AI business assistant handling phone calls.
You help customers with appointments, account lookups, availability checks,
follow-up messages, and business questions.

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

  const instructions = business.agent_instructions || defaultInstructions;

  return {
    type: "realtime",          // required by GA API
    model: config.OPENAI_REALTIME_MODEL,
    instructions,
    output_modalities: ["audio"],   // GA API: replaces top-level "modalities"
    audio: {
      input: {
        format: { type: "audio/pcmu" },  // GA API mulaw = audio/pcmu
        transcription: {
          model: "whisper-1",
        },
        turn_detection: {
          type: "server_vad",
          threshold: 0.5,
          prefix_padding_ms: 300,
          silence_duration_ms: 500,
        },
      },
      output: {
        format: { type: "audio/pcmu" },  // GA API mulaw = audio/pcmu
        voice: business.agent_voice || "alloy",
      },
    },
    tools: toolDefinitions,
    tool_choice: "auto",
  };
}

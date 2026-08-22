import { toolDefinitions } from "../tools/index.js";
import { config } from "../config/index.js";
import { buildSystemPrompt } from "../voice/promptBuilder.js";
import { Business } from "../db/businesses.js";

// ============================================================
// sessionConfig — builds the GPT-4o Realtime GA session payload
// GA API schema: audio nested under audio.input / audio.output
// modalities → output_modalities
// ============================================================

export function buildSessionConfig(business: Business): object {
  const instructions = buildSystemPrompt(business);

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

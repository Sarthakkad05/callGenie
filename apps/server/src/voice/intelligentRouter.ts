// ============================================================
// voice/intelligentRouter.ts — Intelligent Voice Engine Router
// ============================================================

import type { VoiceEngine } from "./engine.js";
import { OpenAIRealtimeEngine } from "./engines/openaiRealtime.js";
import { SarvamVoiceEngine } from "./engines/sarvamEngine.js";
import { getLanguageForCaller } from "./languageResolver.js";
import type { Business } from "../db/businesses.js";
import { config } from "../config/index.js";
import { createLogger } from "../logger.js";

const log = createLogger("ROUTER");

/**
 * Intelligent Router selects the optimal Voice Engine for an incoming call based on:
 *   - Caller language & phone region (+91 vs International)
 *   - Cost efficiency requirements
 *   - Configured environment overrides
 * 
 * Flow:
 *   Incoming Call -> Language & Region Detection ->
 *     • English / International -> OpenAI Realtime Engine
 *     • Indian Regional (Hindi / Marathi / +91) -> Sarvam Pipeline (Saaras + LLM + Bulbul)
 */
export function routeVoiceEngine(
  callSid: string,
  business: Business,
  callerPhone: string = "unknown",
  engineOverride?: string
): VoiceEngine {
  const envMode = engineOverride || config.VOICE_ENGINE;

  // 1. Explicit Engine Overrides (via call param or env)
  if (envMode === "sarvam" || envMode === "sarvam_pipeline") {
    log.info("Engine selected via override (Sarvam)", { callSid });
    return new SarvamVoiceEngine(callSid, business);
  }

  if (envMode === "openai_realtime" || envMode === "realtime" || envMode === "openai") {
    log.info("Engine selected via override (OpenAI Realtime)", { callSid });
    return new OpenAIRealtimeEngine(callSid, business);
  }

  // 2. Intelligent Auto Routing
  const detectedLanguage = getLanguageForCaller(callerPhone);
  const isIndianCaller = callerPhone.startsWith("+91") || detectedLanguage === "hi-IN" || detectedLanguage === "mr-IN";

  if (isIndianCaller) {
    log.info("Intelligent Router selected Sarvam Engine for Indian regional call", {
      callSid,
      callerPhone,
      detectedLanguage,
    });
    return new SarvamVoiceEngine(callSid, business);
  }

  log.info("Intelligent Router selected OpenAI Realtime Engine for International call", {
    callSid,
    callerPhone,
    detectedLanguage,
  });

  return new OpenAIRealtimeEngine(callSid, business);
}

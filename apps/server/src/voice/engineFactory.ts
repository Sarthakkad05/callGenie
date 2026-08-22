import type { VoiceEngine } from "./engine.js";
import { routeVoiceEngine } from "./intelligentRouter.js";
import type { Business } from "../db/businesses.js";

/**
 * Factory for creating Voice Engines.
 * 
 * Delegates to IntelligentRouter to select between OpenAI Realtime and Sarvam
 * based on caller region, language, and configuration.
 */
export function createVoiceEngine(
  callSid: string,
  business: Business,
  callerPhone: string = "unknown",
  engineOverride?: string
): VoiceEngine {
  return routeVoiceEngine(callSid, business, callerPhone, engineOverride);
}

// ============================================================
// voice/types.ts — call session state and info types
//
// These types are PROVIDER-AGNOSTIC. They describe the logical
// state of a call from the business's perspective, not from
// Twilio's or OpenAI's perspective.
// ============================================================

/**
 * Lifecycle states of a call session.
 *
 * Transitions:
 *   CREATED -> CONNECTING -> LISTENING
 *   LISTENING -> USER_SPEAKING -> THINKING
 *   THINKING -> AI_SPEAKING -> LISTENING  (next turn)
 *   USER_SPEAKING -> INTERRUPTED          (barge-in, Phase 8)
 *   Any -> ENDING -> ENDED
 *   Any -> ERROR
 */
export type CallSessionState =
  | "CREATED"       // Session constructed, not yet connecting
  | "CONNECTING"    // initialize() called, waiting for voice engine
  | "LISTENING"     // Connected and idle — waiting for caller to speak
  | "USER_SPEAKING" // VAD detected speech; caller is speaking
  | "THINKING"      // Caller finished; AI is processing the request
  | "AI_SPEAKING"   // AI is generating and streaming audio to caller
  | "INTERRUPTED"   // Caller spoke while AI was speaking (Phase 8)
  | "ENDING"        // end() called; cleanup in progress
  | "ENDED"         // Session fully terminated
  | "ERROR";        // Unrecoverable error occurred

/**
 * Lightweight snapshot of a call session's identity and state.
 *
 * Safe to log, serialize, and pass to observability / metrics layers.
 * Does not hold any provider-specific types.
 */
export interface CallSessionInfo {
  /** Unique call identifier (Twilio CallSid or provider equivalent) */
  callId: string;
  /** Business this call belongs to */
  businessId: string;
  /** Caller's phone number or identifier ("unknown" if unavailable) */
  caller: string;
  /** BCP-47 language tag for this session (e.g. "en-IN", "hi-IN", "mr-IN") */
  language: string;
  /** Current lifecycle state */
  state: CallSessionState;
  /** Arbitrary metadata accumulated during the session (tool results, etc.) */
  metadata: Record<string, unknown>;
  /** When this session was created */
  startedAt: Date;
}

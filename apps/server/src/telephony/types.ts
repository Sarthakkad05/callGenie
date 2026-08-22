// ============================================================
// telephony/types.ts — provider-agnostic telephony interfaces
//
// Design goal: CallSession and all business logic (RAG, tools,
// calendar) must depend ONLY on these interfaces, never on
// Twilio, Sarvam, or any other concrete provider.
// ============================================================

import type { FastifyInstance } from "fastify";

/**
 * AudioChannel abstracts the outbound audio path to the caller.
 *
 * The concrete implementation handles the provider-specific wire
 * format (e.g. Twilio's JSON media envelope, SIP RTP, etc.).
 *
 * CallSession calls sendAudio() with raw base64-encoded g711_ulaw
 * audio and does NOT need to know how it reaches the caller.
 */
export interface AudioChannel {
  /**
   * Send a base64-encoded g711_ulaw audio chunk to the caller.
   * Must be safe to call before the channel is fully ready —
   * implementations should buffer or no-op until ready.
   */
  sendAudio(base64Audio: string): void;

  /**
   * Instantly clear the outbound audio buffer.
   * Used for barge-in / interruption handling when the caller speaks.
   */
  clear(): void;
}

/**
 * TelephonyProvider abstracts the incoming call path.
 *
 * A provider is responsible for:
 *  - Registering the webhook route (POST /incoming-call or SIP equivalent)
 *  - Registering the media stream route (WebSocket, RTP, etc.)
 *  - Creating AudioChannel instances for each live call
 *  - Parsing provider-specific wire frames and forwarding audio
 *    to CallSession via the generic AudioChannel interface
 *
 * CallSession, RealtimeClient, tools, and all business logic
 * MUST NOT depend on provider-specific types or SDKs.
 *
 * To add a new provider (e.g. Indian SIP):
 *   1. Create IndianTelephonyProvider implements TelephonyProvider
 *   2. Set TELEPHONY_PROVIDER=indian in the environment
 *   3. server.ts selects the correct provider - nothing else changes
 */
export interface TelephonyProvider {
  /**
   * Register all HTTP and WebSocket routes needed by this provider
   * with the given Fastify application instance.
   */
  registerRoutes(app: FastifyInstance): void;
}

// ============================================================
// telephony/twilio/provider.ts — TwilioTelephonyProvider
//
// Implements TelephonyProvider for Twilio PSTN + Media Streams.
// Registers the two Twilio-facing routes:
//   POST /incoming-call  — webhook that returns TwiML
//   WS   /media-stream   — bidirectional audio bridge
//
// To switch to a different telephony provider in the future,
// replace this class in server.ts — nothing else needs to change.
// ============================================================

import type { FastifyInstance } from "fastify";
import type { TelephonyProvider } from "../types.js";
import { handleIncomingCall } from "./incomingCall.js";
import {
  registerMediaStreamHandler,
  getActiveSessionCount,
} from "./mediaStream.js";

// Re-export so server.ts has a single import point for this provider
export { getActiveSessionCount };

/**
 * TwilioTelephonyProvider wires Twilio webhooks and Media Streams
 * into the Fastify application.
 *
 * All Twilio-specific HTTP/WebSocket route handling is registered
 * here. CallSession and RealtimeClient are unaware of Twilio.
 */
export class TwilioTelephonyProvider implements TelephonyProvider {
  registerRoutes(app: FastifyInstance): void {
    // POST /incoming-call — Twilio calls this when a call arrives.
    // Returns TwiML instructing Twilio to open a Media Stream.
    app.post("/incoming-call", handleIncomingCall);

    // WS /media-stream — bidirectional g711_ulaw audio bridge.
    // Twilio connects here immediately after /incoming-call responds.
    registerMediaStreamHandler(app);

    console.log("[TELEPHONY] TwilioTelephonyProvider routes registered");
  }
}

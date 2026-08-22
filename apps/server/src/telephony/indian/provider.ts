// ============================================================
// telephony/indian/provider.ts — Indian Telephony Provider
// ============================================================

import type { FastifyInstance } from "fastify";
import type { TelephonyProvider } from "../types.js";
import { handleIndianIncomingCall } from "./incomingCall.js";
import { registerIndianMediaStreamHandler } from "./mediaStream.js";
import { createLogger } from "../../logger.js";

const log = createLogger("INDIAN_PROVIDER");

export class IndianTelephonyProvider implements TelephonyProvider {
  registerRoutes(app: FastifyInstance): void {
    // POST /indian/incoming-call — Webhook for Indian SIP/exotel calls
    app.post("/indian/incoming-call", handleIndianIncomingCall);

    // WS /indian/media-stream — WebSocket bridge for audio streaming
    registerIndianMediaStreamHandler(app);

    log.info("IndianTelephonyProvider routes registered (/indian/incoming-call, /indian/media-stream)");
  }
}

// ============================================================
// mediaStream.ts — Twilio Media Stream WebSocket handler
//
// This is a TWILIO-SPECIFIC module. It knows about Twilio's
// WebSocket event format (connected/start/media/stop) and parses
// it. All Twilio-specific parsing lives here.
//
// It creates a TwilioAudioChannel (which encapsulates the Twilio
// outbound wire format) and passes it to the provider-agnostic
// CallSession. CallSession never sees Twilio types.
// ============================================================

import type { FastifyInstance, FastifyRequest } from "fastify";
import type { WebSocket } from "ws";
import { CallSession } from "../../voice/callSession.js";
import { getLanguageForCaller } from "../../voice/languageResolver.js";
import { getBusinessById } from "../../db/businesses.js";
import { TwilioAudioChannel } from "./audioChannel.js";
import { createVoiceEngine } from "../../voice/engineFactory.js";
import { createLogger } from "../../logger.js";
import { verifySignedCallToken } from "./security.js";
import { config } from "../../config/index.js";

const log = createLogger("WS");

// ── Twilio media stream message shapes ─────────────────────
// These types live here, not in CallSession, because they are
// Twilio-specific and CallSession must not depend on them.

interface TwilioStartPayload {
  callSid?: string;
  streamSid?: string;
  customParameters?: Record<string, string>;
}

interface TwilioMediaPayload {
  payload: string; // base64-encoded g711_ulaw audio
}

interface TwilioStreamMessage {
  event?: string;
  start?: TwilioStartPayload;
  media?: TwilioMediaPayload;
}

// Active call sessions keyed by callSid
const sessions = new Map<string, CallSession>();

/**
 * Returns the number of currently active call sessions.
 * Exported for use in the /health endpoint via TwilioTelephonyProvider.
 */
export function getActiveSessionCount(): number {
  return sessions.size;
}

/**
 * Register the WebSocket handler for the /media-stream route.
 * Must be called after @fastify/websocket is registered.
 *
 * Twilio connects here immediately after /incoming-call returns TwiML
 * and streams raw g711_ulaw audio frames which pass directly to the
 * Realtime API via CallSession.receiveAudio() — no re-encoding needed.
 */
export function registerMediaStreamHandler(fastify: FastifyInstance): void {
  fastify.get(
    "/media-stream",
    { websocket: true },
    (connection: unknown, _request: FastifyRequest) => {
      const query = _request.query as {
        token?: string;
        businessId?: string;
        callerPhone?: string;
      };

      const secret = config.TWILIO_AUTH_TOKEN || config.SUPABASE_SERVICE_ROLE_KEY;
      const verifiedPayload = query.token ? verifySignedCallToken(query.token, secret) : null;

      if (query.token && !verifiedPayload) {
        log.warn("Rejected media stream connection (invalid or expired session token)");
        const socket = (connection as { socket: WebSocket }).socket;
        socket.close();
        return;
      }

      const resolvedBusinessId = verifiedPayload?.businessId ?? query.businessId;
      const caller = verifiedPayload?.callerPhone ?? (query.callerPhone ? decodeURIComponent(query.callerPhone) : "unknown");

      log.info("New media stream connection", {
        businessId: resolvedBusinessId ?? "(none)",
        authenticatedViaToken: !!verifiedPayload,
      });

      const socket = (connection as { socket: WebSocket }).socket;

      // Create the AudioChannel for this connection.
      // It encapsulates the Twilio-specific wire format so CallSession
      // does not need to know about it.
      const audioChannel = new TwilioAudioChannel(socket);

      let callSession: CallSession | null = null;
      let connectionLog = log;

      // ── Message handler ───────────────────────────────────
      socket.on("message", async (rawData: Buffer | string) => {
        const rawMessage: string =
          rawData instanceof Buffer ? rawData.toString("utf8") : String(rawData);

        let msg: TwilioStreamMessage;
        try {
          msg = JSON.parse(rawMessage) as TwilioStreamMessage;
        } catch {
          connectionLog.warn("Failed to parse Twilio message");
          return;
        }

        switch (msg.event) {
          case "connected":
            connectionLog.debug("Stream connected");
            break;

          case "start": {
            // businessId comes from token, customParameters, or query param
            const businessId =
              resolvedBusinessId ??
              msg.start?.customParameters?.["businessId"];

            connectionLog.info("Start event received", { resolvedBusinessId: businessId ?? "(none)" });

            if (!businessId) {
              connectionLog.error("Missing businessId in stream URL, token, and customParameters");
              socket.close();
              break;
            }

            const business = await getBusinessById(businessId);
            if (!business) {
              connectionLog.error("Business not found", { businessId });
              socket.close();
              break;
            }

            const callSid =
              msg.start?.callSid ?? `unknown-${Date.now()}`;
            const streamSid = msg.start?.streamSid ?? "";

            // Bind context to connection logger
            connectionLog = log.child({ callId: callSid, streamSid });

            // Tell the AudioChannel its streamSid so outbound audio
            // can be routed correctly by Twilio.
            audioChannel.setStreamSid(streamSid);

            // Create the VoiceEngine for this call via IntelligentRouter.
            const engineOverride = verifiedPayload?.engine ?? (query as any)?.engine;
            const voiceEngine = createVoiceEngine(callSid, business, caller, engineOverride);

            // Construct provider-agnostic CallSession.
            // Receives AudioChannel (telephony) and VoiceEngine (AI) — knows nothing
            // about Twilio wire format or OpenAI API specifics.
            const language = getLanguageForCaller(caller);
            callSession = new CallSession(
              callSid,
              audioChannel,
              business.id,
              voiceEngine,
              caller,
              language
            );
            sessions.set(callSid, callSession);

            await callSession.initialize();
            connectionLog.info("CallSession started");
            break;
          }

          case "media": {
            // Forward the raw g711_ulaw audio to the AI engine.
            // No format conversion needed — both Twilio and OpenAI use audio/pcmu.
            const payload = msg.media?.payload;
            if (payload && callSession) {
              callSession.receiveAudio(payload);
            }
            break;
          }

          case "stop": {
            connectionLog.info("Stream stop event received");
            if (callSession) {
              sessions.delete(getCallSidFromSession(callSession));
              await callSession.end();
              callSession = null;
            }
            break;
          }
        }
      });

      // ── Close handler ─────────────────────────────────────
      socket.on("close", async () => {
        connectionLog.info("Connection closed");
        if (callSession) {
          sessions.delete(getCallSidFromSession(callSession));
          await callSession.end();
          callSession = null;
        }
      });

      // ── Error handler ─────────────────────────────────────
      socket.on("error", (err: Error) => {
        connectionLog.error("WebSocket error", { error: err.message });
      });
    }
  );

  log.info("WebSocket handler registered");
}

// ── Internal helpers ──────────────────────────────────────────

function getCallSidFromSession(target: CallSession): string {
  for (const [sid, session] of sessions.entries()) {
    if (session === target) return sid;
  }
  return "";
}

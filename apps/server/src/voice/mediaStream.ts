// ============================================================
// mediaStream.ts — WebSocket /media-stream route handler
// Bridges Twilio Media Stream ↔ CallSession (Realtime API)
// ============================================================

import type { FastifyInstance, FastifyRequest } from "fastify";
import type { WebSocket } from "ws";
import { CallSession } from "./callSession.js";

import { getBusinessById } from "../db/businesses.js";

// Active call sessions keyed by callSid
const sessions = new Map<string, CallSession>();

/**
 * Returns the number of currently active call sessions.
 * Exported for use in the /health endpoint.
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
 * Realtime API — no decoding or re-encoding required.
 */
export function registerMediaStreamHandler(fastify: FastifyInstance): void {
  fastify.get(
    "/media-stream",
    { websocket: true },
    (connection: unknown, _request: FastifyRequest) => {
      const query = _request.query as { businessId?: string };
      console.log("[WS] New media stream connection — businessId from URL:", query.businessId ?? "(none)");

      const socket = (connection as { socket: WebSocket }).socket;
      let callSession: CallSession | null = null;

      // ── Message handler ─────────────────────────────────────
      socket.on("message", async (rawData: Buffer | string) => {
        const rawMessage: string =
          rawData instanceof Buffer ? rawData.toString("utf8") : String(rawData);

        let parsed: { event?: string; start?: { callSid?: string; customParameters?: Record<string, string> } };
        try {
          parsed = JSON.parse(rawMessage) as typeof parsed;
        } catch {
          console.warn("[WS] Failed to parse message");
          return;
        }

        switch (parsed.event) {
          case "connected":
            console.log("[WS] Stream connected");
            break;

          case "start": {
            // businessId can come from URL query param OR Twilio customParameters
            const businessId =
              query.businessId ??
              parsed.start?.customParameters?.["businessId"];

            console.log("[WS] Start event — resolved businessId:", businessId ?? "(none)");

            if (!businessId) {
              console.error("[WS] Missing businessId in stream URL and customParameters");
              socket.close();
              break;
            }

            const business = await getBusinessById(businessId);
            if (!business) {
              console.error(`[WS] Business not found: ${businessId}`);
              socket.close();
              break;
            }

            const callSid = parsed.start?.callSid ?? `unknown-${Date.now()}`;
            callSession = new CallSession(callSid, socket, business);
            sessions.set(callSid, callSession);

            // Initialize opens the Realtime WebSocket connection
            await callSession.initialize();

            // Forward the full start message so callSession can extract streamSid
            await callSession.handleMediaMessage(rawMessage);
            break;
          }

          case "media":
            await callSession?.handleMediaMessage(rawMessage);
            break;

          case "stop":
            await callSession?.handleMediaMessage(rawMessage);
            if (callSession) {
              sessions.delete(getCallSidFromSession(callSession));
            }
            break;
        }
      });

      // ── Close handler ───────────────────────────────────────
      socket.on("close", async () => {
        console.log("[WS] Connection closed");
        if (callSession) {
          await callSession.end();
        }
      });

      // ── Error handler ───────────────────────────────────────
      socket.on("error", (err: Error) => {
        console.error("[WS ERROR]", err);
      });
    }
  );

  console.log("[WS] WebSocket handler registered");
}

// ── Internal helpers ──────────────────────────────────────────

function getCallSidFromSession(target: CallSession): string {
  for (const [sid, session] of sessions.entries()) {
    if (session === target) return sid;
  }
  return "";
}

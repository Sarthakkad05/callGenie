// ============================================================
// telephony/indian/mediaStream.ts — Indian Telephony Media Stream handler
// ============================================================

import type { FastifyInstance, FastifyRequest } from "fastify";
import type { WebSocket } from "ws";
import { CallSession } from "../../voice/callSession.js";
import { getLanguageForCaller } from "../../voice/languageResolver.js";
import { getBusinessById } from "../../db/businesses.js";
import { IndianAudioChannel } from "./audioChannel.js";
import { createVoiceEngine } from "../../voice/engineFactory.js";
import { createLogger } from "../../logger.js";

const log = createLogger("INDIAN_WS");

interface IndianStreamMessage {
  event?: string;
  streamId?: string;
  callId?: string;
  media?: {
    payload: string; // base64-encoded audio
  };
}

const sessions = new Map<string, CallSession>();

export function registerIndianMediaStreamHandler(fastify: FastifyInstance): void {
  fastify.get(
    "/indian/media-stream",
    { websocket: true },
    (connection: unknown, _request: FastifyRequest) => {
      const query = _request.query as {
        businessId?: string;
        callerPhone?: string;
        callId?: string;
      };

      const socket = (connection as { socket: WebSocket }).socket;
      const caller = query.callerPhone ? decodeURIComponent(query.callerPhone) : "+919999999999";
      const callSid = query.callId ?? `in-call-${Date.now()}`;

      log.info("New Indian media stream connection", { businessId: query.businessId, caller, callSid });

      const audioChannel = new IndianAudioChannel(socket);
      let callSession: CallSession | null = null;

      socket.on("message", async (rawData: Buffer | string) => {
        const rawMessage = rawData instanceof Buffer ? rawData.toString("utf8") : String(rawData);

        let msg: IndianStreamMessage;
        try {
          msg = JSON.parse(rawMessage) as IndianStreamMessage;
        } catch {
          log.warn("Failed to parse Indian stream message");
          return;
        }

        switch (msg.event) {
          case "connected":
          case "start": {
            const businessId = query.businessId;
            if (!businessId) {
              log.error("Missing businessId in Indian stream URL");
              socket.close();
              break;
            }

            const business = await getBusinessById(businessId);
            if (!business) {
              log.error("Business not found for Indian call", { businessId });
              socket.close();
              break;
            }

            const streamId = msg.streamId ?? `stream-${Date.now()}`;
            audioChannel.setStreamId(streamId);

            const voiceEngine = createVoiceEngine(callSid, business, caller);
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
            log.info("Indian CallSession initialized", { language, callSid });
            break;
          }

          case "media": {
            const payload = msg.media?.payload;
            if (payload && callSession) {
              callSession.receiveAudio(payload);
            }
            break;
          }

          case "stop": {
            log.info("Indian stream stop event received");
            if (callSession) {
              sessions.delete(callSid);
              await callSession.end();
              callSession = null;
            }
            break;
          }
        }
      });

      socket.on("close", async () => {
        log.info("Indian connection closed");
        if (callSession) {
          sessions.delete(callSid);
          await callSession.end();
          callSession = null;
        }
      });

      socket.on("error", (err: Error) => {
        log.error("Indian WebSocket error", { error: err.message });
      });
    }
  );

  log.info("Indian WebSocket handler registered");
}

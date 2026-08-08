// ============================================================
// twilioHandler.ts — handles POST /incoming-call webhook
// ============================================================

import type { FastifyRequest, FastifyReply } from "fastify";
import { config } from "../config/index.js";
import { buildTwiMLResponse } from "./audioUtils.js";

// Twilio sends POST bodies as application/x-www-form-urlencoded
interface TwilioWebhookBody {
  CallSid?: string;
  From?: string;
  To?: string;
  CallStatus?: string;
}

import { getBusinessByPhone, getBusinessById } from "../db/businesses.js";

/**
 * Fastify route handler for POST /incoming-call.
 *
 * Twilio calls this endpoint when someone dials the Twilio number.
 * We respond with TwiML that greets the caller and opens a
 * Media Stream WebSocket connection so we can process audio.
 *
 * Supports an optional `?businessId=<uuid>` query param to bypass
 * the phone-number lookup — useful for outbound test calls.
 */
export async function handleIncomingCall(
  request: FastifyRequest<{ Body: TwilioWebhookBody; Querystring: { businessId?: string } }>,
  reply: FastifyReply
): Promise<void> {
  const body = request.body as TwilioWebhookBody;
  const callSid = body?.CallSid ?? "UNKNOWN";
  const to = body?.To ?? "";
  const from = body?.From ?? "";

  // Option A: businessId passed directly in the URL — skip phone lookup
  const businessIdParam = request.query?.businessId;
  const business = businessIdParam
    ? await getBusinessById(businessIdParam)
    : (await getBusinessByPhone(to)) ?? (await getBusinessByPhone(from));

  if (!business || !business.onboarding_complete) {
    console.log(`[TWILIO] Rejected call to ${to} from ${from} (no active business found)`);
    return reply
      .header("Content-Type", "text/xml; charset=utf-8")
      .send(`<?xml version="1.0" encoding="UTF-8"?><Response><Say>This number is not configured. Goodbye.</Say></Response>`) as unknown as void;
  }

  console.log(`[TWILIO] Incoming call for business: ${business.name} (call: ${callSid})`);

  // Build the WebSocket URL for the media stream
  // PUBLIC_BASE_URL is https://... → replace with wss://
  const baseUrl = config.PUBLIC_BASE_URL ?? `http://localhost:${config.PORT}`;
  const websocketUrl = baseUrl
    .replace(/^https:\/\//, "wss://")
    .replace(/^http:\/\//, "ws://")
    .replace(/\/$/, "") + `/media-stream?businessId=${business.id}`;

  const twiml = buildTwiMLResponse(websocketUrl);

  return reply
    .header("Content-Type", "text/xml; charset=utf-8")
    .send(twiml) as unknown as void;
}

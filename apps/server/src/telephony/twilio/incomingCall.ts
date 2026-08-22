// ============================================================
// twilioHandler.ts — handles POST /incoming-call webhook
// ============================================================

import type { FastifyRequest, FastifyReply } from "fastify";
import { config } from "../../config/index.js";
import { buildTwiMLResponse } from "./twiml.js";
import { createLogger } from "../../logger.js";
import { validateTwilioRequest, createSignedCallToken } from "./security.js";
import { getBusinessByPhone, getBusinessById } from "../../db/businesses.js";

const log = createLogger("TWILIO");

// Twilio sends POST bodies as application/x-www-form-urlencoded
interface TwilioWebhookBody {
  CallSid?: string;
  From?: string;
  To?: string;
  CallStatus?: string;
  [key: string]: unknown;
}

/**
 * Fastify route handler for POST /incoming-call.
 *
 * Twilio calls this endpoint when someone dials the Twilio number.
 * We respond with TwiML that greets the caller and opens a
 * Media Stream WebSocket connection so we can process audio.
 */
export async function handleIncomingCall(
  request: FastifyRequest<{ Body: TwilioWebhookBody; Querystring: { businessId?: string } }>,
  reply: FastifyReply
): Promise<void> {
  // ── 1. Validate X-Twilio-Signature ──────────────────────────
  const authToken = config.TWILIO_AUTH_TOKEN;
  if (authToken) {
    const twilioSignature = request.headers["x-twilio-signature"] as string | undefined;
    const protocol = request.headers["x-forwarded-proto"] ?? request.protocol;
    const host = request.headers["x-forwarded-host"] ?? request.hostname;
    const fullUrl = `${protocol}://${host}${request.raw.url}`;

    const isValid = validateTwilioRequest(
      authToken,
      twilioSignature,
      fullUrl,
      (request.body as Record<string, unknown>) ?? {}
    );

    if (!isValid) {
      log.warn("Rejected call due to invalid Twilio signature", { url: fullUrl });
      return reply.status(403).send("Forbidden: Invalid Twilio Signature") as unknown as void;
    }
  }

  const body = request.body as TwilioWebhookBody;
  const callSid = body?.CallSid ?? `call-${Date.now()}`;
  const to = body?.To ?? "";
  const from = body?.From ?? "";

  // ── 2. Business resolution ──────────────────────────────────
  const businessIdParam = request.query?.businessId;
  const business = businessIdParam
    ? await getBusinessById(businessIdParam)
    : (await getBusinessByPhone(to)) ?? (await getBusinessByPhone(from));

  if (!business || !business.onboarding_complete) {
    log.warn("Rejected call (no active business found)", { to, from });
    return reply
      .header("Content-Type", "text/xml; charset=utf-8")
      .send(`<?xml version="1.0" encoding="UTF-8"?><Response><Say>This number is not configured. Goodbye.</Say></Response>`) as unknown as void;
  }

  log.info("Incoming call authenticated", { 
    callId: callSid, 
    businessId: business.id, 
    businessName: business.name,
    from,
    to
  });

  // ── 3. Create short-lived signed call token ─────────────────
  const engineParam = (request.query as Record<string, string | undefined>)?.engine;
  const secret = config.TWILIO_AUTH_TOKEN || config.SUPABASE_SERVICE_ROLE_KEY;
  const sessionToken = createSignedCallToken(
    { businessId: business.id, callSid, callerPhone: from, engine: engineParam },
    secret
  );

  // Build the WebSocket URL for the media stream with token
  const baseUrl = config.PUBLIC_BASE_URL ?? `http://localhost:${config.PORT}`;
  const websocketUrl =
    baseUrl
      .replace(/^https:\/\//, "wss://")
      .replace(/^http:\/\//, "ws://")
      .replace(/\/$/, "") +
    `/media-stream?token=${encodeURIComponent(sessionToken)}`;

  const twiml = buildTwiMLResponse(websocketUrl, business.id);

  return reply
    .header("Content-Type", "text/xml; charset=utf-8")
    .send(twiml) as unknown as void;
}


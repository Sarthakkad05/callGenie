// ============================================================
// telephony/indian/incomingCall.ts — Inbound call handler for +91 numbers
// ============================================================

import type { FastifyRequest, FastifyReply } from "fastify";
import { config } from "../../config/index.js";
import { createLogger } from "../../logger.js";
import { getBusinessByPhone, getBusinessById } from "../../db/businesses.js";

const log = createLogger("INDIAN_TEL");

interface IndianCallWebhookBody {
  callId?: string;
  fromNumber?: string;
  toNumber?: string;
  [key: string]: unknown;
}

/**
 * Route handler for POST /indian/incoming-call (Indian +91 numbers).
 */
export async function handleIndianIncomingCall(
  request: FastifyRequest<{ Body: IndianCallWebhookBody; Querystring: { businessId?: string } }>,
  reply: FastifyReply
): Promise<void> {
  const body = request.body as IndianCallWebhookBody;
  const callId = body?.callId ?? `in-call-${Date.now()}`;
  const fromNumber = body?.fromNumber ?? "+919999999999";
  const toNumber = body?.toNumber ?? "+910000000000";

  const businessIdParam = request.query?.businessId;
  const business = businessIdParam
    ? await getBusinessById(businessIdParam)
    : (await getBusinessByPhone(toNumber)) ?? (await getBusinessByPhone(fromNumber));

  if (!business || !business.onboarding_complete) {
    log.warn("Rejected Indian call (no active business found)", { toNumber, fromNumber });
    return reply.status(404).send({ status: "error", message: "Business not found" });
  }

  log.info("Incoming call from Indian number (+91)", {
    callId,
    businessId: business.id,
    from: fromNumber,
    to: toNumber,
  });

  const baseUrl = config.PUBLIC_BASE_URL ?? `http://localhost:${config.PORT}`;
  const websocketUrl =
    baseUrl
      .replace(/^https:\/\//, "wss://")
      .replace(/^http:\/\//, "ws://")
      .replace(/\/$/, "") +
    `/indian/media-stream?businessId=${business.id}&callerPhone=${encodeURIComponent(fromNumber)}&callId=${callId}`;

  return reply.status(200).send({
    status: "success",
    action: "connect_websocket",
    streamUrl: websocketUrl,
    businessId: business.id,
  });
}

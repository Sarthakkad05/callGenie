// ============================================================
// telephony/twilio/security.ts — Webhook Signature & Token Validation
// ============================================================

import twilio from "twilio";
import crypto from "crypto";
import { createLogger } from "../../logger.js";

const log = createLogger("SECURITY");

export interface SessionTokenPayload {
  businessId: string;
  callSid: string;
  callerPhone: string;
  engine?: string;
  exp: number; // Unix timestamp in seconds
}

/**
 * Validates that an incoming HTTP request genuinely originated from Twilio.
 * Checks the X-Twilio-Signature header against the configured Twilio Auth Token.
 */
export function validateTwilioRequest(
  authToken: string,
  twilioSignature: string | undefined,
  url: string,
  params: Record<string, unknown>
): boolean {
  if (!twilioSignature) {
    log.warn("Missing X-Twilio-Signature header");
    return false;
  }

  try {
    const isValid = twilio.validateRequest(authToken, twilioSignature, url, params);
    if (!isValid) {
      log.warn("Twilio request signature validation failed", { url });
    }
    return isValid;
  } catch (err) {
    log.error("Error during Twilio request validation", { error: err instanceof Error ? err.message : String(err) });
    return false;
  }
}

/**
 * Create a short-lived HMAC-signed session token for WebSocket authentication.
 * Binds businessId, callSid, and callerPhone so identity cannot be spoofed.
 */
export function createSignedCallToken(
  payload: Omit<SessionTokenPayload, "exp">,
  secret: string,
  ttlSeconds: number = 300
): string {
  const fullPayload: SessionTokenPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };

  const payloadB64 = Buffer.from(JSON.stringify(fullPayload)).toString("base64url");
  const signature = crypto
    .createHmac("sha256", secret)
    .update(payloadB64)
    .digest("base64url");

  return `${payloadB64}.${signature}`;
}

/**
 * Verifies a short-lived HMAC-signed session token.
 * Returns the decoded payload if valid and unexpired, or null if invalid.
 */
export function verifySignedCallToken(
  token: string,
  secret: string
): SessionTokenPayload | null {
  if (!token || !token.includes(".")) {
    log.warn("Invalid session token format");
    return null;
  }

  const [payloadB64, signature] = token.split(".");
  if (!payloadB64 || !signature) {
    return null;
  }

  const expectedSignature = crypto
    .createHmac("sha256", secret)
    .update(payloadB64)
    .digest("base64url");

  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSignature))) {
    log.warn("Session token signature mismatch");
    return null;
  }

  try {
    const payloadJson = Buffer.from(payloadB64, "base64url").toString("utf-8");
    const payload = JSON.parse(payloadJson) as SessionTokenPayload;

    const now = Math.floor(Date.now() / 1000);
    if (payload.exp < now) {
      log.warn("Session token expired", { expiredAt: payload.exp, now });
      return null;
    }

    return payload;
  } catch (err) {
    log.error("Failed to parse session token payload", { error: err instanceof Error ? err.message : String(err) });
    return null;
  }
}

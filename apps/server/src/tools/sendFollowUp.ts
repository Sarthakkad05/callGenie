import twilio from "twilio";
import { config } from "../config/index.js";
import { logAnalyticsEvent } from "../db/transcripts.js";

// ============================================================
// sendFollowUp — plain async tool (no LangChain base class)
// ============================================================

export interface SendFollowUpInput {
  customerPhone: string;
  message: string;
}

export const sendFollowUpDefinition = {
  type: "function" as const,
  name: "sendFollowUp",
  description:
    "Send a follow-up SMS message to a customer's phone number. " +
    "Use this after appointments or when the customer requests a reminder. " +
    "Returns a message ID confirming the SMS was sent.",
  parameters: {
    type: "object",
    properties: {
      customerPhone: {
        type: "string",
        description: "Customer phone number to send the follow-up SMS to",
      },
      message: {
        type: "string",
        description: "The follow-up message content to send to the customer",
      },
    },
    required: ["customerPhone", "message"],
  },
};

import { getBusinessById } from "../db/businesses.js";

export async function sendFollowUp(args: SendFollowUpInput, businessId: string): Promise<string> {
  console.log(
    `\x1b[36m[TOOL] sendFollowUp | to: ${args.customerPhone}\x1b[0m`
  );

  void logAnalyticsEvent(null, "followup_sent", undefined, "sendFollowUp", {
    recipient: args.customerPhone,
  });

  const business = await getBusinessById(businessId);
  if (!business || !business.twilio_account_sid || !business.twilio_auth_token || !business.twilio_phone_number) {
    console.warn("[TOOL] sendFollowUp — Twilio not configured for business, skipping SMS");
    return JSON.stringify({ sent: false, error: "Twilio not configured for this business" });
  }

  try {
    const client = twilio(business.twilio_account_sid, business.twilio_auth_token);
    const message = await client.messages.create({
      body: args.message,
      from: business.twilio_phone_number,
      to: args.customerPhone,
    });

    const result = {
      sent: true,
      messageId: message.sid,
      recipient: args.customerPhone,
      preview: args.message.slice(0, 80) + (args.message.length > 80 ? "..." : ""),
      timestamp: new Date().toISOString(),
    };

    console.log(
      `\x1b[36m[TOOL] sendFollowUp | Sent SID: ${message.sid}\x1b[0m`
    );
    return JSON.stringify(result);
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    console.error(`[TOOL] sendFollowUp Twilio error:`, errorMessage);
    return JSON.stringify({ sent: false, error: errorMessage });
  }
}


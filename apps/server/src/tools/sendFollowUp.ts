import { config } from "../config/index.js";
import { analytics } from "../analytics/index.js";
import { messagingProvider } from "../messaging/index.js";
import { createLogger } from "../logger.js";

const log = createLogger("TOOL");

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

export async function sendFollowUp(args: SendFollowUpInput, businessId: string): Promise<string> {
  const toolLog = log.child({ tool: "sendFollowUp", recipient: args.customerPhone, businessId });
  toolLog.info("Starting follow-up SMS tool");

  void analytics.trackEvent({
    businessId,
    eventType: "followup_sent",
    toolName: "sendFollowUp",
    metadata: { recipient: args.customerPhone },
  });

  try {
    const messageId = await messagingProvider.sendSms(businessId, args.customerPhone, args.message);

    const result = {
      sent: true,
      messageId,
      recipient: args.customerPhone,
      preview: args.message.slice(0, 80) + (args.message.length > 80 ? "..." : ""),
      timestamp: new Date().toISOString(),
    };

    toolLog.info("Follow-up SMS sent successfully", { messageId });
    return JSON.stringify(result);
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    toolLog.error("Follow-up SMS failed", { error: errorMessage });
    return JSON.stringify({ sent: false, error: errorMessage });
  }
}


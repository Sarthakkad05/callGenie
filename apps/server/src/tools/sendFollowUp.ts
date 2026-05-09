import { StructuredTool } from "@langchain/core/tools";
import { SendFollowUpSchema, type SendFollowUpInput } from "@ai-call-agent/shared";

// ============================================================
// sendFollowUp tool
// ============================================================

export class SendFollowUpTool extends StructuredTool {
  name = "sendFollowUp";
  description =
    "Send a follow-up SMS message to a customer's phone number. " +
    "Use this after appointments or when the customer requests a reminder. " +
    "Returns a message ID confirming the SMS was sent.";
  schema = SendFollowUpSchema;

  protected async _call(input: SendFollowUpInput): Promise<string> {
    const messageId = `MSG-${Math.random().toString(36).toUpperCase().slice(2, 10)}`;

    const result = {
      sent: true,
      messageId,
      recipient: input.customerPhone,
      preview: input.message.slice(0, 80) + (input.message.length > 80 ? "..." : ""),
      timestamp: new Date().toISOString(),
    };

    console.log(
      `\x1b[36m[TOOL] sendFollowUp | to: ${input.customerPhone} | messageId: ${messageId}\x1b[0m`
    );

    return JSON.stringify(result);
  }
}

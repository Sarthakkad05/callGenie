import twilio from "twilio";
import { getBusinessById } from "../../db/businesses.js";
import { config } from "../../config/index.js";
import { createLogger } from "../../logger.js";
import type { MessagingProvider } from "../types.js";

const log = createLogger("TWILIO_SMS");

export class TwilioMessagingProvider implements MessagingProvider {
  async sendSms(businessId: string, to: string, message: string): Promise<string> {
    const business = await getBusinessById(businessId);
    
    const accountSid = business?.twilio_account_sid || config.TWILIO_ACCOUNT_SID;
    const authToken = business?.twilio_auth_token || config.TWILIO_AUTH_TOKEN;
    const fromPhone = business?.twilio_phone_number || config.TWILIO_PHONE_NUMBER;

    if (!accountSid || !authToken || !fromPhone) {
      log.warn("Twilio credentials not configured, skipping SMS", { businessId });
      throw new Error("Twilio credentials not configured for SMS");
    }

    try {
      const client = twilio(accountSid, authToken);
      const result = await client.messages.create({
        body: message,
        from: fromPhone,
        to,
      });
      
      log.info("SMS sent successfully", { messageSid: result.sid, to, businessId });
      return result.sid;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      log.error("Twilio SMS error", { error: errorMessage, to, businessId });
      throw new Error(`Failed to send SMS: ${errorMessage}`);
    }
  }
}

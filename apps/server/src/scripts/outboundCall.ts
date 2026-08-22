import "dotenv/config";
import twilio from "twilio";
import { config } from "../config/index.js";

// ============================================================
// scripts/outboundCall.ts — Trigger an Outbound Test Call via Twilio
//
// Usage:
//   pnpm --filter @ai-call-agent/server exec tsx src/scripts/outboundCall.ts --to=+918263040092 --engine=openai
//   pnpm --filter @ai-call-agent/server exec tsx src/scripts/outboundCall.ts --to=+918263040092 --engine=sarvam
// ============================================================

function parseArgs() {
  const args = process.argv.slice(2);
  let to = "+918263040092";
  let engine: "openai_realtime" | "sarvam" = "openai_realtime";

  for (const arg of args) {
    if (arg.startsWith("--to=")) {
      const parts = arg.split("=");
      if (parts[1]) to = parts[1].trim();
    } else if (arg.startsWith("--engine=")) {
      const parts = arg.split("=");
      const val = parts[1]?.trim().toLowerCase();
      if (val === "sarvam" || val === "sarvam_pipeline") {
        engine = "sarvam";
      } else if (val === "openai" || val === "openai_realtime" || val === "realtime") {
        engine = "openai_realtime";
      }
    }
  }

  // Ensure +91 prefix for Indian numbers
  if (!to.startsWith("+")) {
    if (to.length === 10) {
      to = `+91${to}`;
    } else {
      to = `+${to}`;
    }
  }

  return { to, engine };
}

import { getBusinessByPhone, DEFAULT_BUSINESS } from "../db/businesses.js";

async function placeOutboundCall() {
  const { to, engine } = parseArgs();

  // Resolve business from Supabase by Twilio number
  const business = (await getBusinessByPhone(config.TWILIO_PHONE_NUMBER || "")) ?? DEFAULT_BUSINESS;

  console.log("\n========================================================");
  console.log("             📞 OUTBOUND TEST CALL INITIATOR            ");
  console.log("========================================================");
  console.log(`Business Name:   ${business.name} (${business.id})`);
  console.log(`Target Phone:    ${to}`);
  console.log(`Twilio Caller:   ${config.TWILIO_PHONE_NUMBER}`);
  console.log(`AI Voice Engine: ${engine === "openai_realtime" ? "OpenAI GPT-Realtime (Speech-to-Speech)" : "Sarvam AI (Saaras STT -> LLM -> Bulbul TTS)"}`);
  console.log(`Public Base URL: ${config.PUBLIC_BASE_URL}`);

  if (!config.TWILIO_ACCOUNT_SID || !config.TWILIO_AUTH_TOKEN || !config.TWILIO_PHONE_NUMBER) {
    console.error("\n❌ Error: Twilio credentials or phone number missing in .env");
    process.exit(1);
  }

  if (!config.PUBLIC_BASE_URL) {
    console.error("\n❌ Error: PUBLIC_BASE_URL (ngrok URL) is missing in .env");
    process.exit(1);
  }

  const client = twilio(config.TWILIO_ACCOUNT_SID, config.TWILIO_AUTH_TOKEN);

  // Webhook URL that Twilio will fetch when the recipient picks up the phone
  const webhookUrl = `${config.PUBLIC_BASE_URL}/incoming-call?businessId=${business.id}&engine=${engine}`;

  console.log(`Webhook URL:     ${webhookUrl}`);
  console.log("\nPlacing outbound call via Twilio API...");

  try {
    const call = await client.calls.create({
      to,
      from: config.TWILIO_PHONE_NUMBER,
      url: webhookUrl,
      statusCallback: `${config.PUBLIC_BASE_URL}/api/telephony/status-callback`,
      statusCallbackEvent: ["initiated", "ringing", "answered", "completed"],
    });

    console.log(`\n✅ Call successfully dispatched!`);
    console.log(`   Call SID:   ${call.sid}`);
    console.log(`   Status:     ${call.status}`);
    console.log(`   Direction:  ${call.direction}`);
    console.log("\n📱 Your phone should ring shortly. Once answered:");
    if (engine === "openai_realtime") {
      console.log("   • You are talking to OpenAI GPT-Realtime in English/Hinglish.");
      console.log("   • Try testing tool calling: 'Can you check available appointment slots tomorrow?'");
      console.log("   • Try interrupting Aria mid-sentence to test neural barge-in.");
    } else {
      console.log("   • You are talking to Sarvam Voice Engine (Saaras STT + Bulbul TTS).");
      console.log("   • Speak in Hindi, Marathi, or Hinglish: 'नमस्ते, मुझे कल डॉक्टर का अपॉइंटमेंट चाहिए।'");
      console.log("   • Test native Indian dialect accuracy and Bulbul voice synthesis.");
    }
    console.log("========================================================\n");
  } catch (err: any) {
    console.error("\n❌ Failed to place call:", err.message);
    if (err.code === 21214 || err.code === 21217 || err.code === 21408) {
      console.error("   Note: If your Twilio account is a trial account, the destination number must be verified in Twilio Console under Verified Caller IDs.");
    }
  }
}

placeOutboundCall().catch(console.error);

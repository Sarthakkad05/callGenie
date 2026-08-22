import "dotenv/config";
import OpenAI from "openai";
import { config } from "../config/index.js";

async function testPostCallAnalysis() {
  console.log("==================================================");
  console.log("  TEST: Post-Call CRM Summary & SMS Extraction    ");
  console.log("==================================================");

  const openai = new OpenAI({ apiKey: config.OPENAI_API_KEY });
  const sampleTranscript = [
    { role: "assistant", content: "Hello! You have reached Sarthak Hotel in Nagpur. How can I help you today?" },
    { role: "user", content: "Hi, I would like to book a Deluxe room for 2 nights starting tomorrow under the name Sarthak." },
    { role: "assistant", content: "Certainly! I have reserved a Deluxe room at Rs 4000/night for tomorrow for 2 nights under Sarthak. Check-in is at 2 PM. We look forward to hosting you!" },
    { role: "user", content: "Great, please send me a confirmation message. Thank you!" },
    { role: "assistant", content: "You're welcome! You will receive a confirmation shortly. Have a wonderful day!" },
  ];

  const conversationText = sampleTranscript
    .map((t) => `${t.role.toUpperCase()}: ${t.content}`)
    .join("\n");

  const start = Date.now();
  const completion = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [
      {
        role: "system",
        content:
          "You are an AI post-call analysis assistant. Analyze the conversation transcript and return a JSON object with:\n" +
          "- summary: string (concise 1-2 sentence summary of what caller wanted and what happened)\n" +
          "- sentiment: 'positive' | 'neutral' | 'negative'\n" +
          "- bookingConfirmed: boolean (true if an appointment or room booking was requested or confirmed)\n" +
          "- followUpSmsNeeded: boolean (true if user requested confirmation or booking occurred)\n" +
          "- smsMessage: string (a friendly, polite SMS message summarizing booking or thanking them for calling). Format response as valid JSON only.",
      },
      {
        role: "user",
        content: `Conversation transcript:\n${conversationText}`,
      },
    ],
    response_format: { type: "json_object" },
  });

  const analysis = JSON.parse(completion.choices[0]?.message?.content || "{}");
  console.log(`Extraction completed in ${Date.now() - start}ms:`);
  console.log(JSON.stringify(analysis, null, 2));
}

testPostCallAnalysis().catch(console.error);

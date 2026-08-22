import "dotenv/config";
import OpenAI from "openai";
import { chatCompletionTools } from "../tools/index.js";
import { handleToolCall } from "../realtime/toolRegistry.js";
import { SentenceChunker } from "../voice/engines/sentenceChunker.js";
import { detectLanguageFromTranscript } from "../voice/languageResolver.js";
import { config } from "../config/index.js";

async function testSarvamToolCallingAndLatency() {
  console.log("==================================================");
  console.log("  TEST: Sarvam Tool Calling & Streaming Execution ");
  console.log("==================================================");

  const openai = new OpenAI({ apiKey: config.OPENAI_API_KEY });
  const businessId = "dcaaf689-9c6a-4b60-9824-6650e5d45481";

  // Simulate incoming Marathi / Hindi user query requesting availability
  const userQuery = "नमस्ते, मुझे कल दो बजे के लिए अपॉइंटमेंट चेक करना है। क्या स्लॉट खाली है?";
  console.log(`Caller (Hindi/Marathi): "${userQuery}"`);

  const detectedLang = detectLanguageFromTranscript(userQuery);
  console.log(`Language Detected: ${detectedLang}`);

  const messages: any[] = [
    {
      role: "system",
      content:
        "You are Aria, the AI receptionist for Sarthak Hotel in Nagpur. " +
        "When the customer asks about availability, call checkAvailability. " +
        "Answer politely and concisely in Hindi/Hinglish.",
    },
    { role: "user", content: userQuery },
  ];

  const startTime = Date.now();
  let firstClauseTimeMs = 0;
  const receivedChunks: string[] = [];

  const chunker = new SentenceChunker((chunk) => {
    if (firstClauseTimeMs === 0) {
      firstClauseTimeMs = Date.now() - startTime;
      console.log(`⚡ [SentenceChunker] FIRST CLAUSE EMITTED in ${firstClauseTimeMs}ms: "${chunk}"`);
    } else {
      console.log(`   [SentenceChunker] Subsequent chunk: "${chunk}"`);
    }
    receivedChunks.push(chunk);
  });

  // ── Step 1: LLM Tool Call Turn ─────────────────────────────
  console.log("\n▶ Calling streaming LLM (gpt-4o-mini) with tools...");
  const stream1 = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    messages,
    tools: chatCompletionTools,
    tool_choice: "auto",
    stream: true,
  });

  let toolCallsMap: Record<number, { id: string; name: string; arguments: string }> = {};
  let hasToolCall = false;

  for await (const chunk of stream1) {
    const delta = chunk.choices[0]?.delta;
    if (delta?.tool_calls) {
      hasToolCall = true;
      for (const tc of delta.tool_calls) {
        const idx = tc.index;
        if (!toolCallsMap[idx]) {
          toolCallsMap[idx] = {
            id: tc.id || `call_${idx}`,
            name: tc.function?.name || "",
            arguments: tc.function?.arguments || "",
          };
        } else {
          if (tc.function?.name) toolCallsMap[idx].name += tc.function.name;
          if (tc.function?.arguments) toolCallsMap[idx].arguments += tc.function.arguments;
        }
      }
    }
  }

  if (hasToolCall) {
    const toolCall = Object.values(toolCallsMap)[0]!;
    console.log(`\n✅ Model triggered tool call: ${toolCall.name}(${toolCall.arguments})`);

    const toolStart = Date.now();
    const args = JSON.parse(toolCall.arguments || "{}");
    const result = await handleToolCall(toolCall.name, args, businessId);
    const toolDuration = Date.now() - toolStart;
    console.log(`Tool executed in ${toolDuration}ms. Output preview: ${result.slice(0, 120)}...`);

    messages.push({
      role: "assistant",
      content: null,
      tool_calls: [
        {
          id: toolCall.id,
          type: "function",
          function: { name: toolCall.name, arguments: toolCall.arguments },
        },
      ],
    });

    messages.push({
      role: "tool",
      tool_call_id: toolCall.id,
      content: result,
    });

    // ── Step 2: LLM Verbal Stream Resumption ──────────────────
    console.log("\n▶ Streaming final verbal response to caller via SentenceChunker...");
    const stream2 = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages,
      stream: true,
    });

    for await (const chunk of stream2) {
      const delta = chunk.choices[0]?.delta?.content ?? "";
      if (delta) {
        chunker.push(delta);
      }
    }
    chunker.flush();

    console.log(`\n🎉 Total turn completed in ${Date.now() - startTime}ms`);
    console.log(`Total verbal chunks delivered: ${receivedChunks.length}`);
  }
}

testSarvamToolCallingAndLatency().catch(console.error);

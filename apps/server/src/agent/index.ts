import { ChatOpenAI } from "@langchain/openai";
import type { AgentExecutor } from "langchain/agents";
import type { RetrievalQAChain } from "langchain/chains";
import type { SessionState, IntentType } from "@ai-call-agent/shared";

import { config } from "../config/index.js";
import { getVectorStore } from "../db/supabase.js";
import { getSession, upsertSession } from "../db/sessions.js";
import { insertLog } from "../db/callLogs.js";
import { createMemory } from "./memory.js";
import { detectIntent } from "./router.js";
import { createRagChain, runRagChain } from "../chains/ragChain.js";
import { createBookingChain, runBookingChain } from "../chains/bookingChain.js";
import { createGeneralChain, runGeneralChain } from "../chains/generalChain.js";
import { toolDefinitions } from "../tools/index.js";

// ============================================================
// AgentSession — one instance per conversation session
// ============================================================

export class AgentSession {
  private sessionId: string;
  private llm!: ChatOpenAI;
  private memory!: ReturnType<typeof createMemory>;
  private ragChain!: RetrievalQAChain;
  private bookingChain!: AgentExecutor;
  private generalChain!: AgentExecutor;
  private messageCount = 0;
  private currentModel: "gpt-4o" | "gpt-4o-mini";
  private lastIntent: IntentType = "unknown";

  constructor(sessionId: string) {
    this.sessionId = sessionId;
    this.currentModel = config.LLM_MODEL;
  }

  /**
   * Async initialization — must be called before chat().
   * Loads session from DB and initialises all chains.
   */
  async init(): Promise<void> {
    this.llm = new ChatOpenAI({
      openAIApiKey: config.OPENAI_API_KEY,
      modelName: this.currentModel,
      temperature: 0.3,
    });

    this.memory = createMemory(this.llm);

    const vectorStore = getVectorStore();

    // Initialize chains (booking/general are async)
    this.ragChain = createRagChain(this.llm, vectorStore);
    this.bookingChain = await createBookingChain(
      this.llm,
      toolDefinitions,
      this.memory
    );
    this.generalChain = await createGeneralChain(
      this.llm,
      toolDefinitions,
      this.memory
    );

    // Restore existing session from Supabase if it exists
    const existing = await getSession(this.sessionId);
    if (existing) {
      this.messageCount = existing.messageCount;
    }
  }

  /**
   * Send a user message and receive an agent response.
   */
  async chat(userMessage: string): Promise<{ response: string; intent: IntentType }> {
    // Log user message
    await insertLog({
      sessionId: this.sessionId,
      role: "user",
      content: userMessage,
    });

    // Detect intent before routing
    const intent = await detectIntent(userMessage);
    this.lastIntent = intent;

    let response: string;

    try {
      switch (intent) {
        case "booking":
        case "availability":
          response = await runBookingChain(this.bookingChain, userMessage);
          break;

        case "faq":
        case "unknown":
          response = await runRagChain(this.ragChain, userMessage);
          // Fallback: if RAG returns empty, route to general chain
          if (!response.trim()) {
            response = await runGeneralChain(this.generalChain, userMessage);
          }
          break;

        case "lookup":
        case "followup":
        default:
          response = await runGeneralChain(this.generalChain, userMessage);
          break;
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      console.error(`[AgentSession] Chain error:`, errMsg);
      response =
        "I'm sorry, I encountered an error processing your request. Please try again, or I can connect you with a human representative.";
    }

    // Ensure we always have a response
    if (!response.trim()) {
      response =
        "I'm sorry, I didn't get a clear response. Could you rephrase your question?";
    }

    this.messageCount += 2; // user + assistant

    // Log assistant response
    await insertLog({
      sessionId: this.sessionId,
      role: "assistant",
      content: response,
    });

    // Persist session state
    await upsertSession(this.sessionId, undefined, this.messageCount);

    return { response, intent };
  }

  /**
   * Switch the active LLM model and reinitialise all chains.
   */
  async switchModel(model: "gpt-4o" | "gpt-4o-mini"): Promise<void> {
    this.currentModel = model;
    this.llm = new ChatOpenAI({
      openAIApiKey: config.OPENAI_API_KEY,
      modelName: model,
      temperature: 0.3,
    });

    const vectorStore = getVectorStore();
    this.ragChain = createRagChain(this.llm, vectorStore);
    this.bookingChain = await createBookingChain(
      this.llm,
      toolDefinitions,
      this.memory
    );
    this.generalChain = await createGeneralChain(
      this.llm,
      toolDefinitions,
      this.memory
    );
  }

  /**
   * Reset the in-memory conversation state.
   * (Supabase session record is updated separately via upsertSession.)
   */
  async reset(): Promise<void> {
    this.memory = createMemory(this.llm);
    this.messageCount = 0;
    await upsertSession(this.sessionId, "", 0);
  }

  getSessionSummary(): SessionState {
    return {
      sessionId: this.sessionId,
      messageCount: this.messageCount,
      summary: undefined,
      lastActive: new Date(),
    };
  }

  getModel(): string {
    return this.currentModel;
  }

  getLastIntent(): IntentType {
    return this.lastIntent;
  }
}

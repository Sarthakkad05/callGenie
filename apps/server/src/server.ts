import "dotenv/config";
import Fastify from "fastify";
import cors from "@fastify/cors";
import { config } from "./config/index.js";
import { AgentSession } from "./agent/index.js";
import { getLogs } from "./db/callLogs.js";
import { deleteSession } from "./db/sessions.js";
import { detectIntent } from "./agent/router.js";

// ============================================================
// Fastify server
// ============================================================

const app = Fastify({ logger: config.NODE_ENV !== "development" });

await app.register(cors, { origin: true });

// In-memory session cache: sessionId → AgentSession
const sessionCache = new Map<string, AgentSession>();

async function getOrCreateSession(sessionId: string): Promise<AgentSession> {
  let session = sessionCache.get(sessionId);
  if (!session) {
    session = new AgentSession(sessionId);
    await session.init();
    sessionCache.set(sessionId, session);
  }
  return session;
}

// ============================================================
// Routes
// ============================================================

// GET /health
app.get("/health", async () => ({
  status: "ok",
  uptime: Math.floor(process.uptime()),
  model: config.LLM_MODEL,
  nodeEnv: config.NODE_ENV,
  activeSessions: sessionCache.size,
  timestamp: new Date().toISOString(),
}));

// POST /chat
app.post<{
  Body: { sessionId: string; message: string };
}>("/chat", async (request, reply) => {
  const { sessionId, message } = request.body;

  if (!sessionId || !message) {
    return reply.status(400).send({
      error: "Both 'sessionId' and 'message' are required.",
    });
  }

  const session = await getOrCreateSession(sessionId);
  const { response, intent } = await session.chat(message);
  const summary = session.getSessionSummary();

  return {
    sessionId,
    response,
    intent,
    messageCount: summary.messageCount,
  };
});

// POST /session/:sessionId/switch-model
app.post<{
  Params: { sessionId: string };
  Body: { model: "gpt-4o" | "gpt-4o-mini" };
}>("/session/:sessionId/switch-model", async (request, reply) => {
  const { sessionId } = request.params;
  const { model } = request.body;

  if (!["gpt-4o", "gpt-4o-mini"].includes(model)) {
    return reply
      .status(400)
      .send({ error: "model must be 'gpt-4o' or 'gpt-4o-mini'" });
  }

  const session = await getOrCreateSession(sessionId);
  await session.switchModel(model);

  return { model, message: "Model switched successfully." };
});

// DELETE /session/:sessionId
app.delete<{ Params: { sessionId: string } }>(
  "/session/:sessionId",
  async (request) => {
    const { sessionId } = request.params;
    sessionCache.delete(sessionId);
    const deleted = await deleteSession(sessionId);
    return { deleted };
  }
);

// GET /session/:sessionId/logs
app.get<{ Params: { sessionId: string } }>(
  "/session/:sessionId/logs",
  async (request) => {
    const { sessionId } = request.params;
    const logs = await getLogs(sessionId);
    return { sessionId, logs };
  }
);

// ============================================================
// Start
// ============================================================

try {
  await app.listen({ port: config.PORT, host: "0.0.0.0" });
  console.log(`\n🚀 Aria server running on http://localhost:${config.PORT}`);
  console.log(`   Model: ${config.LLM_MODEL}`);
  console.log(`   Environment: ${config.NODE_ENV}\n`);
} catch (err) {
  console.error("❌ Server failed to start:", err);
  process.exit(1);
}

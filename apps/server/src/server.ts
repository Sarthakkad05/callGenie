import "dotenv/config";
import Fastify, { FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import formbody from "@fastify/formbody";
import multipart from "@fastify/multipart";
import { config } from "./config/index.js";
import {
  getTranscript,
  getCalls,
} from "./db/transcripts.js";
import {
  getBusinessById,
  updateBusiness,
  validateTwilioCredentials,
  type Business,
} from "./db/businesses.js";
import { getCustomers, createCustomer } from "./db/customers.js";
import { getAnalyticsSummary, getCallsOverTime, getConfigStats } from "./db/dashboard.js";

// ── Telephony ─────────────────────────────────────────────
import type { TelephonyProvider } from "./telephony/types.js";
import {
  TwilioTelephonyProvider,
  getActiveSessionCount,
} from "./telephony/twilio/provider.js";
import { IndianTelephonyProvider } from "./telephony/indian/provider.js";

import { processAndSeedDocuments, type RawFile } from "./db/documents.js";

function getBusinessId(request: FastifyRequest): string | undefined {
  const header = request.headers["x-business-id"];
  return Array.isArray(header) ? header[0] : header;
}

import { rateLimiterHook, setupGracefulShutdown } from "./middleware/hardening.js";

// ============================================================
// Fastify server
// ============================================================

const app = Fastify({ logger: config.NODE_ENV !== "development" });

await app.register(cors, { origin: true });
await app.register(formbody);
await app.register(multipart, { limits: { fileSize: 5 * 1024 * 1024 /* 5MB */ } });
await app.register(import("@fastify/websocket"));

// Production hardening: rate limiting and graceful shutdown setup
app.addHook("onRequest", rateLimiterHook);
setupGracefulShutdown(app);

// ============================================================
// Routes — Health + Voice
// ============================================================

app.get("/health", async () => ({
  status: "ok",
  uptime: Math.floor(process.uptime()),
  model: config.OPENAI_REALTIME_MODEL,
  telephonyProvider: config.TELEPHONY_PROVIDER,
  voiceEngine: config.VOICE_ENGINE,
  nodeEnv: config.NODE_ENV,
  memoryUsageMB: Math.round(process.memoryUsage().rss / (1024 * 1024)),
  timestamp: new Date().toISOString(),
  voiceEnabled: true,
  twilioNumber: config.TWILIO_PHONE_NUMBER ?? null,
  activeCallSessions: getActiveSessionCount(),
}));

// ── Register telephony routes via provider ─────────────────
// Controlled by TELEPHONY_PROVIDER=twilio|indian env variable.
const telephonyProvider: TelephonyProvider =
  config.TELEPHONY_PROVIDER === "indian"
    ? new IndianTelephonyProvider()
    : new TwilioTelephonyProvider();

telephonyProvider.registerRoutes(app);

// ============================================================
// Routes — Phase 4 Business APIs
// ============================================================

app.get<{ Params: { businessId: string } }>("/api/business/:businessId", async (request, reply) => {
  const business = await getBusinessById(request.params.businessId);
  if (!business) return reply.status(404).send({ error: "Business not found" });
  return business;
});

app.put<{ Params: { businessId: string }; Body: Partial<Business> }>("/api/business/:businessId", async (request, reply) => {
  try {
    const updated = await updateBusiness(request.params.businessId, request.body);
    return updated;
  } catch (err) {
    return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.post<{ Params: { businessId: string }; Body: { accountSid: string; authToken: string; phoneNumber: string } }>(
  "/api/business/:businessId/validate-twilio",
  async (request, reply) => {
    const { accountSid, authToken, phoneNumber } = request.body;
    const result = await validateTwilioCredentials(accountSid, authToken, phoneNumber);
    if (!result.valid) {
      return reply.status(400).send({ error: result.error });
    }
    return { valid: true };
  }
);

app.post<{ Params: { businessId: string } }>("/api/business/:businessId/reseed", async (request, reply) => {
  const businessId = request.params.businessId;
  const parts = request.parts();
  const rawFiles: RawFile[] = [];

  for await (const part of parts) {
    if (part.type === "file") {
      const chunks: Buffer[] = [];
      for await (const chunk of part.file) {
        chunks.push(chunk as Buffer);
      }
      rawFiles.push({ filename: part.filename, buffer: Buffer.concat(chunks) });
    }
  }

  const result = await processAndSeedDocuments(businessId, rawFiles);
  if (!result.success) {
    return reply.status(400).send({ error: result.error });
  }

  return result;
});

app.get<{ Params: { businessId: string } }>("/api/business/:businessId/config", async (request) => {
  const businessId = request.params.businessId;
  const stats = await getConfigStats(businessId);

  return {
    ...stats,
    model: config.OPENAI_REALTIME_MODEL,
  };
});

// ============================================================
// Routes — Dashboard API (Phase 3)
// ============================================================

// GET /api/calls
app.get<{ Querystring: { limit?: string; offset?: string } }>(
  "/api/calls",
  async (request) => {
    const limit = Math.min(Number(request.query.limit ?? 20), 100);
    const offset = Number(request.query.offset ?? 0);
    const bId = getBusinessId(request);

    return await getCalls(bId, limit, offset);
  }
);

// GET /api/calls/:sessionId
app.get<{ Params: { sessionId: string } }>(
  "/api/calls/:sessionId",
  async (request, reply) => {
    const transcript = await getTranscript(request.params.sessionId);
    if (!transcript) {
      return reply.status(404).send({ error: "Transcript not found" });
    }
    
    const bId = getBusinessId(request);
    // Simple permission check
    if (bId && (transcript as any).business_id !== bId) {
      return reply.status(403).send({ error: "Forbidden" });
    }

    return { transcript };
  }
);

// GET /api/customers
app.get<{ Querystring: { search?: string; limit?: string; offset?: string } }>(
  "/api/customers",
  async (request) => {
    const limit = Math.min(Number(request.query.limit ?? 20), 100);
    const offset = Number(request.query.offset ?? 0);
    const search = request.query.search?.trim();
    const bId = getBusinessId(request);

    return await getCustomers(bId, search, limit, offset);
  }
);

// POST /api/customers
app.post<{
  Body: {
    name: string;
    email?: string;
    phone?: string;
    preferredService?: string;
    notes?: string;
  };
}>("/api/customers", async (request, reply) => {
  const { name, email, phone, preferredService, notes } = request.body;
  const bId = getBusinessId(request);

  if (!name) {
    return reply.status(400).send({ error: "name is required" });
  }
  const result = await createCustomer({
    business_id: bId || null,
    name,
    email: email || null,
    phone: phone || null,
    preferred_service: preferredService || null,
    notes: notes || null,
  });

  if (result.error) {
    return reply.status(400).send({ error: result.error });
  }
  return { customer: result.customer };
});

// GET /api/analytics/summary
app.get("/api/analytics/summary", async (request) => {
  const bId = getBusinessId(request);
  return await getAnalyticsSummary(bId);
});

// GET /api/analytics/calls-over-time
app.get<{ Querystring: { period?: string } }>(
  "/api/analytics/calls-over-time",
  async (request) => {
    const period = request.query.period ?? "7d";
    const days = period === "90d" ? 90 : period === "30d" ? 30 : 7;
    const bId = getBusinessId(request);
    
    return await getCallsOverTime(bId, days);
  }
);

// GET /api/config
app.get("/api/config", async (request) => {
  const bId = getBusinessId(request);
  const stats = await getConfigStats(bId);

  return {
    businessName: "Aria AI Business", // Legacy fallback
    ...stats,
    model: config.OPENAI_REALTIME_MODEL,
  };
});

// POST /api/config/reseed — uses raw OpenAI SDK for embeddings
app.post("/api/config/reseed", async (request, reply) => {
  const parts = request.parts();
  const rawFiles: RawFile[] = [];
  const bId = getBusinessId(request) ?? null;

  for await (const part of parts) {
    if (part.type === "file") {
      const chunks: Buffer[] = [];
      for await (const chunk of part.file) {
        chunks.push(chunk as Buffer);
      }
      rawFiles.push({ filename: part.filename, buffer: Buffer.concat(chunks) });
    }
  }

  const result = await processAndSeedDocuments(bId, rawFiles);
  if (!result.success) {
    return reply.status(400).send({ error: result.error });
  }

  return result;
});

// ============================================================
// Deprecated REST chat routes — return 410 Gone
// Realtime API is now the primary interface for conversations.
// ============================================================

app.post("/chat", async (_request, reply) => {
  return reply.status(410).send({
    error: "Deprecated",
    message: "Text chat endpoint removed. Use the GPT-4o Realtime API WebSocket.",
  });
});

app.post("/session/:sessionId/switch-model", async (_request, reply) => {
  return reply.status(410).send({
    error: "Deprecated",
    message: "Session model switching removed. Configure via OPENAI_REALTIME_MODEL env var.",
  });
});

// ============================================================
// Start
// ============================================================

try {
  await app.listen({ port: config.PORT, host: "0.0.0.0" });
  console.log(`\n🚀 Aria server running on http://localhost:${config.PORT}`);
  console.log(`   Model: ${config.OPENAI_REALTIME_MODEL}`);
  console.log(`   Environment: ${config.NODE_ENV}\n`);
} catch (err) {
  console.error("❌ Server failed to start:", err);
  process.exit(1);
}

import "dotenv/config";
import Fastify, { FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import formbody from "@fastify/formbody";
import multipart from "@fastify/multipart";
import OpenAI from "openai";
import { config } from "./config/index.js";
import { supabase } from "./db/supabase.js";
import {
  getTranscript,
  getRecentTranscripts,
} from "./db/transcripts.js";
import {
  getBusinessById,
  updateBusiness,
  validateTwilioCredentials,
} from "./db/businesses.js";

// ── Voice ──────────────────────────────────────────────────
import { handleIncomingCall } from "./voice/twilioHandler.js";
import {
  registerMediaStreamHandler,
  getActiveSessionCount,
} from "./voice/mediaStream.js";

// ── OpenAI client (for reseed embeddings) ─────────────────
const openai = new OpenAI({ apiKey: config.OPENAI_API_KEY });

// ── Simple text chunker (replaces LangChain splitter) ─────
function chunkText(
  text: string,
  chunkSize = 500,
  chunkOverlap = 50
): string[] {
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    const end = Math.min(start + chunkSize, text.length);
    chunks.push(text.slice(start, end).trim());
    start += chunkSize - chunkOverlap;
  }
  return chunks.filter((c) => c.length > 0);
}

function getBusinessId(request: FastifyRequest): string | undefined {
  const header = request.headers["x-business-id"];
  return Array.isArray(header) ? header[0] : header;
}

// ============================================================
// Fastify server
// ============================================================

const app = Fastify({ logger: config.NODE_ENV !== "development" });

await app.register(cors, { origin: true });
await app.register(formbody);
await app.register(multipart, { limits: { fileSize: 5 * 1024 * 1024 /* 5MB */ } });
await app.register(import("@fastify/websocket"));

// ============================================================
// Routes — Health + Voice
// ============================================================

app.get("/health", async () => ({
  status: "ok",
  uptime: Math.floor(process.uptime()),
  model: config.OPENAI_REALTIME_MODEL,
  nodeEnv: config.NODE_ENV,
  timestamp: new Date().toISOString(),
  voiceEnabled: true,
  twilioNumber: config.TWILIO_PHONE_NUMBER ?? null,
  activeCallSessions: getActiveSessionCount(),
}));

app.post("/incoming-call", handleIncomingCall);
registerMediaStreamHandler(app);

// ============================================================
// Routes — Phase 4 Business APIs
// ============================================================

app.get<{ Params: { businessId: string } }>("/api/business/:businessId", async (request, reply) => {
  const business = await getBusinessById(request.params.businessId);
  if (!business) return reply.status(404).send({ error: "Business not found" });
  return business;
});

app.put<{ Params: { businessId: string }; Body: any }>("/api/business/:businessId", async (request, reply) => {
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
  const rawFiles: { filename: string; buffer: Buffer }[] = [];

  for await (const part of parts) {
    if (part.type === "file") {
      const chunks: Buffer[] = [];
      for await (const chunk of part.file) {
        chunks.push(chunk as Buffer);
      }
      rawFiles.push({ filename: part.filename, buffer: Buffer.concat(chunks) });
    }
  }

  if (rawFiles.length === 0) {
    return reply.status(400).send({ error: "No files uploaded" });
  }

  // Delete all existing document rows for this business
  await supabase.from("documents").delete().eq("business_id", businessId);

  const allChunks: Array<{ content: string; metadata: Record<string, unknown> }> = [];

  for (const file of rawFiles) {
    let text = "";
    const lower = file.filename.toLowerCase();

    if (lower.endsWith(".pdf")) {
      try {
        const pdfParseModule = await import("pdf-parse");
        const pdfParseFn = (pdfParseModule as any).default ?? pdfParseModule;
        const parsed = await pdfParseFn(file.buffer) as { text: string };
        text = parsed.text;
      } catch (err) {
        console.error(`[RESEED] Failed to parse PDF ${file.filename}:`, err);
        continue;
      }
    } else {
      text = file.buffer.toString("utf-8");
    }

    const textChunks = chunkText(text, 500, 50);
    for (const chunk of textChunks) {
      allChunks.push({
        content: chunk,
        metadata: { source: file.filename, fileName: file.filename },
      });
    }
  }

  if (allChunks.length === 0) {
    return reply.status(400).send({ error: "No extractable text found in uploaded files" });
  }

  const BATCH_SIZE = 100;
  let chunksSeeded = 0;

  for (let i = 0; i < allChunks.length; i += BATCH_SIZE) {
    const batch = allChunks.slice(i, i + BATCH_SIZE);
    const texts = batch.map((d) => d.content);

    const embeddingResponse = await openai.embeddings.create({
      model: "text-embedding-3-small",
      input: texts,
    });

    const rows = batch.map((doc, idx) => ({
      business_id: businessId,
      content: doc.content,
      metadata: doc.metadata,
      embedding: embeddingResponse.data[idx]?.embedding ?? [],
    }));

    const { error } = await supabase.from("documents").insert(rows);
    if (error) {
      console.error("[RESEED] DB insert error:", error.message);
    } else {
      chunksSeeded += batch.length;
    }
  }

  return { success: true, chunksSeeded, filesProcessed: rawFiles.length };
});

app.get<{ Params: { businessId: string } }>("/api/business/:businessId/config", async (request) => {
  const businessId = request.params.businessId;
  const { count } = await supabase
    .from("documents")
    .select("*", { count: "exact", head: true })
    .eq("business_id", businessId);

  const { data: lastDoc } = await supabase
    .from("documents")
    .select("created_at")
    .eq("business_id", businessId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return {
    docsCount: count ?? 0,
    lastSeeded: lastDoc?.created_at ?? null,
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

    let query = supabase
      .from("call_transcripts")
      .select("*", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);

    if (bId) query = query.eq("business_id", bId);

    const { data, error, count } = await query;

    if (error) {
      return { calls: [], total: 0 };
    }
    return { calls: data ?? [], total: count ?? 0 };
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

    let query = supabase
      .from("customers")
      .select("*", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);

    if (bId) query = query.eq("business_id", bId);

    if (search) {
      query = query.or(
        `name.ilike.%${search}%,phone.ilike.%${search}%,email.ilike.%${search}%`
      );
    }

    const { data, error, count } = await query;
    if (error) {
      return { customers: [], total: 0 };
    }
    return { customers: data ?? [], total: count ?? 0 };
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
  const { data, error } = await supabase
    .from("customers")
    .insert({
      business_id: bId || null,
      name,
      email: email || null,
      phone: phone || null,
      preferred_service: preferredService || null,
      notes: notes || null,
    })
    .select()
    .single();

  if (error) {
    return reply.status(400).send({ error: error.message });
  }
  return { customer: data };
});

// GET /api/analytics/summary
app.get("/api/analytics/summary", async (request) => {
  const now = new Date();
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() - 7);
  const bId = getBusinessId(request);

  const buildQuery = (table: string, filterByDate?: { col: string; val: string }, filterByEvent?: string) => {
    let q = supabase.from(table).select("*", { count: "exact", head: true });
    if (bId) q = q.eq("business_id", bId);
    if (filterByDate) q = q.gte(filterByDate.col, filterByDate.val);
    if (filterByEvent) q = q.eq("event_type", filterByEvent);
    return q;
  };

  const [
    { count: totalCalls },
    { count: callsToday },
    { count: callsThisWeek },
    { count: totalBookings },
    { count: totalFollowUps },
    { count: resolvedCalls },
  ] = await Promise.all([
    buildQuery("call_transcripts"),
    buildQuery("call_transcripts", { col: "created_at", val: todayStart.toISOString() }),
    buildQuery("call_transcripts", { col: "created_at", val: weekStart.toISOString() }),
    buildQuery("analytics_events", undefined, "appointment_booked"),
    buildQuery("analytics_events", undefined, "followup_sent"),
    (() => {
      let q = supabase.from("call_transcripts").select("*", { count: "exact", head: true }).eq("resolved", true);
      if (bId) q = q.eq("business_id", bId);
      return q;
    })(),
  ]);

  let intentQ = supabase.from("analytics_events").select("intent").not("intent", "is", null);
  if (bId) intentQ = intentQ.eq("business_id", bId);
  const { data: intentData } = await intentQ;

  const intentCounts: Record<string, number> = {};
  for (const row of intentData ?? []) {
    if (row.intent) {
      intentCounts[row.intent] = (intentCounts[row.intent] ?? 0) + 1;
    }
  }
  const intentBreakdown = Object.entries(intentCounts).map(([intent, count]) => ({
    intent,
    count,
  }));

  const tc = totalCalls ?? 0;
  const resolvedRate = tc > 0 ? Math.round(((resolvedCalls ?? 0) / tc) * 100) : 0;

  return {
    totalCalls: tc,
    totalBookings: totalBookings ?? 0,
    totalFollowUps: totalFollowUps ?? 0,
    resolvedRate,
    intentBreakdown,
    callsToday: callsToday ?? 0,
    callsThisWeek: callsThisWeek ?? 0,
  };
});

// GET /api/analytics/calls-over-time
app.get<{ Querystring: { period?: string } }>(
  "/api/analytics/calls-over-time",
  async (request) => {
    const period = request.query.period ?? "7d";
    const days = period === "90d" ? 90 : period === "30d" ? 30 : 7;
    const bId = getBusinessId(request);

    const since = new Date();
    since.setDate(since.getDate() - days);

    let q = supabase
      .from("call_transcripts")
      .select("created_at")
      .gte("created_at", since.toISOString())
      .order("created_at", { ascending: true });
    
    if (bId) q = q.eq("business_id", bId);

    const { data } = await q;

    const buckets: Record<string, number> = {};
    for (let i = days; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      buckets[d.toISOString().slice(0, 10)] = 0;
    }

    for (const row of data ?? []) {
      const day = (row.created_at as string).slice(0, 10);
      if (day in buckets) buckets[day]!++;
    }

    return {
      data: Object.entries(buckets).map(([date, count]) => ({ date, count })),
    };
  }
);

// GET /api/config
app.get("/api/config", async (request) => {
  const bId = getBusinessId(request);

  let q1 = supabase.from("documents").select("*", { count: "exact", head: true });
  if (bId) q1 = q1.eq("business_id", bId);
  const { count } = await q1;

  let q2 = supabase
    .from("documents")
    .select("created_at")
    .order("created_at", { ascending: false })
    .limit(1);
  if (bId) q2 = q2.eq("business_id", bId);
  const { data: lastDoc } = await q2.maybeSingle();

  return {
    businessName: "Aria AI Business", // Could be dynamic if business loaded, but kept for legacy fallback
    docsCount: count ?? 0,
    lastSeeded: lastDoc?.created_at ?? null,
    model: config.OPENAI_REALTIME_MODEL,
  };
});

// POST /api/config/reseed — uses raw OpenAI SDK for embeddings
app.post("/api/config/reseed", async (request, reply) => {
  const parts = request.parts();
  const rawFiles: { filename: string; buffer: Buffer }[] = [];
  const bId = getBusinessId(request);

  for await (const part of parts) {
    if (part.type === "file") {
      const chunks: Buffer[] = [];
      for await (const chunk of part.file) {
        chunks.push(chunk as Buffer);
      }
      rawFiles.push({ filename: part.filename, buffer: Buffer.concat(chunks) });
    }
  }

  if (rawFiles.length === 0) {
    return reply.status(400).send({ error: "No files uploaded" });
  }

  // Delete all existing document rows (filtered if bId present)
  let delQ = supabase.from("documents").delete().neq("id", "00000000-0000-0000-0000-000000000000");
  if (bId) delQ = delQ.eq("business_id", bId);
  await delQ;

  const allChunks: Array<{ content: string; metadata: Record<string, unknown> }> = [];

  for (const file of rawFiles) {
    let text = "";
    const lower = file.filename.toLowerCase();

    if (lower.endsWith(".pdf")) {
      try {
        const pdfParseModule = await import("pdf-parse");
        const pdfParseFn = (pdfParseModule as any).default ?? pdfParseModule;
        const parsed = await pdfParseFn(file.buffer) as { text: string };
        text = parsed.text;
      } catch (err) {
        console.error(`[RESEED] Failed to parse PDF ${file.filename}:`, err);
        continue;
      }
    } else {
      text = file.buffer.toString("utf-8");
    }

    const textChunks = chunkText(text, 500, 50);
    for (const chunk of textChunks) {
      allChunks.push({
        content: chunk,
        metadata: { source: file.filename, fileName: file.filename },
      });
    }
  }

  if (allChunks.length === 0) {
    return reply.status(400).send({ error: "No extractable text found in uploaded files" });
  }

  const BATCH_SIZE = 100;
  let chunksSeeded = 0;

  for (let i = 0; i < allChunks.length; i += BATCH_SIZE) {
    const batch = allChunks.slice(i, i + BATCH_SIZE);
    const texts = batch.map((d) => d.content);

    const embeddingResponse = await openai.embeddings.create({
      model: "text-embedding-3-small",
      input: texts,
    });

    const rows = batch.map((doc, idx) => ({
      business_id: bId || null,
      content: doc.content,
      metadata: doc.metadata,
      embedding: embeddingResponse.data[idx]?.embedding ?? [],
    }));

    const { error } = await supabase.from("documents").insert(rows);
    if (error) {
      console.error("[RESEED] DB insert error:", error.message);
    } else {
      chunksSeeded += batch.length;
    }
  }

  return {
    success: true,
    chunksSeeded,
    filesProcessed: rawFiles.length,
  };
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

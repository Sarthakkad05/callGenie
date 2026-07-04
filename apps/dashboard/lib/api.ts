import axios from "axios";

const BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000";

const api = axios.create({ baseURL: BASE });

// Uniform error handling
api.interceptors.response.use(
  (r) => r,
  (err) => {
    const msg =
      err?.response?.data?.error ??
      err?.message ??
      "Unknown API error";
    console.error("[API]", msg);
    throw new Error(msg);
  }
);

// ── Types ───────────────────────────────────────────────────

export interface TranscriptTurn {
  role: "user" | "assistant" | "tool";
  content: string;
  intent?: string;
  toolName?: string;
  timestamp: string;
}

export interface CallTranscript {
  id: string;
  session_id: string;
  call_sid: string | null;
  turns: TranscriptTurn[];
  intent_log: string[];
  duration_seconds: number | null;
  resolved: boolean;
  created_at: string;
}

export interface Customer {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  preferred_service: string | null;
  notes: string | null;
  last_visit: string | null;
  created_at: string;
  updated_at: string;
}

export interface AnalyticsSummary {
  totalCalls: number;
  totalBookings: number;
  totalFollowUps: number;
  resolvedRate: number;
  intentBreakdown: { intent: string; count: number }[];
  callsToday: number;
  callsThisWeek: number;
}

export interface CallsOverTimeData {
  data: { date: string; count: number }[];
}

export interface ConfigData {
  businessName: string;
  docsCount: number;
  lastSeeded: string | null;
  model: string;
}

export interface HealthData {
  status: string;
  uptime: number;
  model: string;
  nodeEnv: string;
  activeCallSessions: number;
  activeSessions: number;
  twilioNumber: string | null;
  timestamp: string;
}

// ── API functions ────────────────────────────────────────────

export async function getCalls(
  limit = 20,
  offset = 0
): Promise<{ calls: CallTranscript[]; total: number }> {
  const { data } = await api.get("/api/calls", { params: { limit, offset } });
  return data;
}

export async function getCall(
  sessionId: string
): Promise<{ transcript: CallTranscript }> {
  const { data } = await api.get(`/api/calls/${sessionId}`);
  return data;
}

export async function getCustomers(
  search?: string,
  limit = 20,
  offset = 0
): Promise<{ customers: Customer[]; total: number }> {
  const { data } = await api.get("/api/customers", {
    params: { search, limit, offset },
  });
  return data;
}

export async function createCustomer(body: {
  name: string;
  email?: string;
  phone?: string;
  preferredService?: string;
  notes?: string;
}): Promise<{ customer: Customer }> {
  const { data } = await api.post("/api/customers", body);
  return data;
}

export async function getAnalyticsSummary(): Promise<AnalyticsSummary> {
  const { data } = await api.get("/api/analytics/summary");
  return data;
}

export async function getCallsOverTime(
  period: "7d" | "30d" | "90d" = "7d"
): Promise<CallsOverTimeData> {
  const { data } = await api.get("/api/analytics/calls-over-time", {
    params: { period },
  });
  return data;
}

export async function getConfig(): Promise<ConfigData> {
  const { data } = await api.get("/api/config");
  return data;
}

export async function reseedKnowledgeBase(
  files: File[]
): Promise<{ chunksSeeded: number; filesProcessed: number }> {
  const form = new FormData();
  files.forEach((f) => form.append("files", f));
  const { data } = await api.post("/api/config/reseed", form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data;
}

export async function getHealth(): Promise<HealthData> {
  const { data } = await api.get("/health");
  return data;
}

// ── Business APIs (Phase 4) ─────────────────────────────────

export function setBusinessId(id: string | null) {
  if (id) {
    api.defaults.headers.common["X-Business-Id"] = id;
  } else {
    delete api.defaults.headers.common["X-Business-Id"];
  }
}

export interface Business {
  id: string;
  name: string;
  type: string | null;
  owner_email: string;
  twilio_account_sid: string | null;
  twilio_auth_token: string | null;
  twilio_phone_number: string | null;
  agent_name: string;
  agent_voice: string;
  agent_instructions: string | null;
  onboarding_complete: boolean;
  onboarding_step: number;
}

export async function getBusiness(id: string): Promise<Business> {
  const { data } = await api.get(`/api/business/${id}`);
  return data;
}

export async function updateBusiness(id: string, updates: Partial<Business>): Promise<Business> {
  const { data } = await api.put(`/api/business/${id}`, updates);
  return data;
}

export async function validateTwilio(
  id: string,
  accountSid: string,
  authToken: string,
  phoneNumber: string
): Promise<{ valid: boolean }> {
  const { data } = await api.post(`/api/business/${id}/validate-twilio`, {
    accountSid,
    authToken,
    phoneNumber,
  });
  return data;
}

export async function reseedForBusiness(
  id: string,
  files: File[]
): Promise<{ chunksSeeded: number; filesProcessed: number }> {
  const form = new FormData();
  files.forEach((f) => form.append("files", f));
  const { data } = await api.post(`/api/business/${id}/reseed`, form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data;
}

export async function getBusinessConfig(id: string): Promise<ConfigData> {
  const { data } = await api.get(`/api/business/${id}/config`);
  return data;
}

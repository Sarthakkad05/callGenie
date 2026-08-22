import { supabase } from "./supabase.js";
import { createLogger } from "../logger.js";

const log = createLogger("DB");

// ============================================================
// Types
// ============================================================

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


// ============================================================
// Transcript CRUD
// ============================================================

/**
 * Append a single turn to the call_transcripts row for sessionId.
 * Creates the row if it doesn't exist yet.
 */
export async function upsertTranscript(
  sessionId: string,
  callSid: string | null,
  turn: Omit<TranscriptTurn, "timestamp">,
  businessId?: string
): Promise<void> {
  const timestampedTurn: TranscriptTurn = {
    ...turn,
    timestamp: new Date().toISOString(),
  };

  // Fetch existing row
  const { data: existing } = await supabase
    .from("call_transcripts")
    .select("id, turns, intent_log")
    .eq("session_id", sessionId)
    .maybeSingle();

  if (existing) {
    const turns = (existing.turns as TranscriptTurn[]) ?? [];
    const intentLog = (existing.intent_log as string[]) ?? [];
    turns.push(timestampedTurn);
    if (turn.intent && !intentLog.includes(turn.intent)) {
      intentLog.push(turn.intent);
    }

    const { error } = await supabase
      .from("call_transcripts")
      .update({ turns, intent_log: intentLog, call_sid: callSid })
      .eq("id", existing.id);

    if (error) {
      log.error("upsertTranscript update error", { error: error.message, sessionId });
    }
  } else {
    const intentLog: string[] = [];
    if (turn.intent) intentLog.push(turn.intent);

    const { error } = await supabase.from("call_transcripts").insert({
      business_id: businessId,
      session_id: sessionId,
      call_sid: callSid,
      turns: [timestampedTurn],
      intent_log: intentLog,
    });

    if (error) {
      log.error("upsertTranscript insert error", { error: error.message, sessionId });
    }
  }
}

/**
 * Mark the transcript as finalized with duration and resolved status.
 */
export async function finalizeTranscript(
  sessionId: string,
  durationSeconds: number,
  resolved: boolean
): Promise<void> {
  const { error } = await supabase
    .from("call_transcripts")
    .update({ duration_seconds: durationSeconds, resolved })
    .eq("session_id", sessionId);

  if (error) {
    log.error("finalizeTranscript error", { error: error.message, sessionId });
  }
}

/**
 * Retrieve a single transcript by sessionId.
 */
export async function getTranscript(
  sessionId: string
): Promise<CallTranscript | null> {
  const { data, error } = await supabase
    .from("call_transcripts")
    .select("*")
    .eq("session_id", sessionId)
    .maybeSingle();

  if (error) {
    log.error("getTranscript error", { error: error.message, sessionId });
    return null;
  }
  return data as CallTranscript | null;
}

/**
 * Retrieve the most recent transcripts, ordered newest first.
 */
export async function getRecentTranscripts(
  limit: number
): Promise<CallTranscript[]> {
  const { data, error } = await supabase
    .from("call_transcripts")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    log.error("getRecentTranscripts error", { error: error.message });
    return [];
  }
  return (data ?? []) as CallTranscript[];
}

/**
 * Retrieve a paginated list of calls for the dashboard.
 */
export async function getCalls(
  businessId: string | undefined,
  limit: number,
  offset: number
): Promise<{ calls: CallTranscript[]; total: number }> {
  let query = supabase
    .from("call_transcripts")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (businessId) {
    query = query.eq("business_id", businessId);
  }

  const { data, error, count } = await query;

  if (error) {
    log.error("Failed to fetch calls for dashboard", { error: error.message });
    return { calls: [], total: 0 };
  }

  return { calls: data as CallTranscript[], total: count ?? 0 };
}

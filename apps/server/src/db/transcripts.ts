import { supabase } from "./supabase.js";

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
// Analytics helper
// ============================================================

export async function logAnalyticsEvent(
  sessionId: string | null,
  eventType: string,
  intent?: string,
  toolName?: string,
  metadata?: Record<string, unknown>,
  businessId?: string
): Promise<void> {
  const { error } = await supabase.from("analytics_events").insert({
    business_id: businessId,
    session_id: sessionId,
    event_type: eventType,
    intent: intent ?? null,
    tool_name: toolName ?? null,
    metadata: metadata ?? {},
  });
  if (error) {
    console.error(`[DB] logAnalyticsEvent error:`, error.message);
  }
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
      console.error(`[DB] upsertTranscript update error:`, error.message);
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
      console.error(`[DB] upsertTranscript insert error:`, error.message);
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
    console.error(`[DB] finalizeTranscript error:`, error.message);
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
    console.error(`[DB] getTranscript error:`, error.message);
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
    console.error(`[DB] getRecentTranscripts error:`, error.message);
    return [];
  }
  return (data ?? []) as CallTranscript[];
}

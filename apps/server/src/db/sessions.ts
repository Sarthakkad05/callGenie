import type { SessionState } from "@ai-call-agent/shared";
import { supabase } from "./supabase.js";
import { createLogger } from "../logger.js";

const log = createLogger("DB");

// ============================================================
// Session helpers
// ============================================================

/**
 * Upsert a session record in Supabase.
 * Updates summary, message_count, and last_active timestamp.
 */
export async function upsertSession(
  sessionId: string,
  summary: string | undefined,
  messageCount: number
): Promise<void> {
  const { error } = await supabase.from("sessions").upsert(
    {
      session_id: sessionId,
      summary: summary ?? null,
      message_count: messageCount,
      last_active: new Date().toISOString(),
    },
    { onConflict: "session_id" }
  );

  if (error) {
    log.error("Failed to upsert session", { error: error.message, sessionId });
  }
}

/**
 * Retrieve a session record from Supabase.
 * Returns null if the session does not exist.
 */
export async function getSession(
  sessionId: string
): Promise<SessionState | null> {
  const { data, error } = await supabase
    .from("sessions")
    .select("*")
    .eq("session_id", sessionId)
    .single();

  if (error || !data) {
    return null;
  }

  return {
    sessionId: data.session_id as string,
    messageCount: data.message_count as number,
    summary: (data.summary as string | null) ?? undefined,
    lastActive: new Date(data.last_active as string),
  };
}

/**
 * Delete a session record (used by DELETE /session/:id route).
 */
export async function deleteSession(sessionId: string): Promise<boolean> {
  const { error } = await supabase
    .from("sessions")
    .delete()
    .eq("session_id", sessionId);

  return !error;
}

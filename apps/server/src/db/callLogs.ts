import type { CallLog } from "@ai-call-agent/shared";
import { supabase } from "./supabase.js";

// ============================================================
// Call log helpers
// ============================================================

/**
 * Insert a single log entry into the call_logs table.
 */
export async function insertLog(log: CallLog): Promise<void> {
  const { error } = await supabase.from("call_logs").insert({
    session_id: log.sessionId,
    role: log.role,
    content: log.content,
    tool_name: log.toolName ?? null,
    tool_args: log.toolArgs ?? null,
    tool_result: log.toolResult ?? null,
  });

  if (error) {
    console.error(`[DB] Failed to insert call log:`, error.message);
  }
}

/**
 * Retrieve all logs for a given session, ordered by creation time.
 */
export async function getLogs(sessionId: string): Promise<CallLog[]> {
  const { data, error } = await supabase
    .from("call_logs")
    .select("*")
    .eq("session_id", sessionId)
    .order("created_at", { ascending: true });

  if (error || !data) {
    console.error(`[DB] Failed to get logs for session ${sessionId}:`, error?.message);
    return [];
  }

  return data.map((row) => ({
    sessionId: row.session_id as string,
    role: row.role as string,
    content: row.content as string,
    toolName: (row.tool_name as string | null) ?? undefined,
    toolArgs: row.tool_args ?? undefined,
    toolResult: row.tool_result ?? undefined,
  }));
}

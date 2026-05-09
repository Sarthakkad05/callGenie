// ============================================================
// Shared Types — @ai-call-agent/shared
// ============================================================

/** A single message in a conversation */
export interface Message {
  role: "user" | "assistant" | "tool";
  content: string;
}

/** Persisted session state stored in Supabase */
export interface SessionState {
  sessionId: string;
  messageCount: number;
  summary?: string;
  lastActive: Date;
}

/** LLM / agent configuration */
export interface AgentConfig {
  model: "gpt-4o" | "gpt-4o-mini";
  maxTokens: number;
  temperature: number;
}

/** Result of a tool invocation */
export interface ToolResult {
  toolName: string;
  args: Record<string, unknown>;
  result: unknown;
  error?: string;
}

/** A single entry in the call_logs table */
export interface CallLog {
  sessionId: string;
  role: string;
  content: string;
  toolName?: string;
  toolArgs?: unknown;
  toolResult?: unknown;
}

/** Intent classification used by the router */
export type IntentType =
  | "booking"
  | "lookup"
  | "availability"
  | "followup"
  | "faq"
  | "unknown";

// ============================================================
// analytics/callMetrics.ts — Structured per-call metrics telemetry
// ============================================================

import { createLogger } from "../logger.js";
import { config } from "../config/index.js";

const log = createLogger("METRICS");

export interface PerCallMetrics extends Record<string, unknown> {
  event: "voice_response" | "call_summary";
  callId: string;
  businessId: string;
  provider: "twilio" | "indian";
  voiceEngine: "openai_realtime" | "sarvam" | "auto";
  language: string;
  ttfaMs?: number;
  sttMs?: number;
  llmMs?: number;
  ttsMs?: number;
  toolMs?: number;
  ragMs?: number;
  callDurationSeconds?: number;
  interruptions?: number;
  taskOutcome?: "completed" | "failed" | "in_progress";
  estimatedCostUSD?: number;
  error?: string | null;
}

export class CallMetricsTracker {
  private metrics: PerCallMetrics;
  private interruptionCount: number = 0;

  constructor(callId: string, businessId: string, language: string) {
    this.metrics = {
      event: "voice_response",
      callId,
      businessId,
      provider: config.TELEPHONY_PROVIDER,
      voiceEngine: config.VOICE_ENGINE,
      language,
      interruptions: 0,
      taskOutcome: "in_progress",
      error: null,
    };
  }

  incrementInterruptions(): void {
    this.interruptionCount++;
    this.metrics.interruptions = this.interruptionCount;
    log.info("Interruption recorded", { callId: this.metrics.callId, interruptions: this.interruptionCount });
  }

  recordTurnMetrics(metrics: {
    ttfaMs?: number;
    sttMs?: number;
    llmMs?: number;
    ttsMs?: number;
    toolMs?: number;
    ragMs?: number;
  }): void {
    const turnEvent: PerCallMetrics = {
      ...this.metrics,
      event: "voice_response",
      ...metrics,
      estimatedCostUSD: this.estimateCost(metrics.ttfaMs ?? 500),
    };

    // Emit structured JSON telemetry log entry
    log.info(JSON.stringify(turnEvent));
  }

  recordFinalSummary(durationSeconds: number, outcome: "completed" | "failed", error?: string): void {
    const summaryEvent: PerCallMetrics = {
      ...this.metrics,
      event: "call_summary",
      callDurationSeconds: durationSeconds,
      taskOutcome: outcome,
      error: error ?? null,
      estimatedCostUSD: durationSeconds * (this.metrics.voiceEngine === "sarvam" ? 0.0003 : 0.002),
    };

    log.info("Per-call summary metric", summaryEvent);
  }

  private estimateCost(durationMs: number): number {
    const isSarvam = this.metrics.voiceEngine === "sarvam";
    const seconds = durationMs / 1000;
    return isSarvam ? seconds * 0.0003 : seconds * 0.002;
  }
}

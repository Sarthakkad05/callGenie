import OpenAI from "openai";
import { InterruptionManager } from "./interruptionManager.js";
import { CallMetricsTracker } from "../analytics/callMetrics.js";
import { upsertTranscript, finalizeTranscript } from "../db/transcripts.js";
import { messagingProvider } from "../messaging/index.js";
import { config } from "../config/index.js";
import { createLogger } from "../logger.js";
import type { Logger } from "../logger.js";
import type { AudioChannel } from "../telephony/types.js";
import type { VoiceEngine } from "./engine.js";
import type { CallSessionState, CallSessionInfo } from "./types.js";

// ============================================================
// CallSession
// ============================================================

export class CallSession {
  private voiceEngine: VoiceEngine;
  private audioChannel: AudioChannel;
  private interruptionManager: InterruptionManager;
  private metricsTracker: CallMetricsTracker;
  private readonly log: Logger;
  private sessionId: string;
  private businessId: string;
  private callSid: string;
  private startedAt: Date = new Date();
  private isEnded: boolean = false;
  private openai: OpenAI;
  private transcriptHistory: Array<{ role: string; content: string }> = [];

  // ── Session identity & state (Phase 2) ────────────────────
  private state: CallSessionState = "CREATED";
  readonly caller: string;
  readonly language: string;
  readonly metadata: Record<string, unknown> = {};
  private aiSpeakingTriggered: boolean = false;

  /**
   * @param callSid      Unique call identifier (Twilio CallSid or equivalent)
   * @param audioChannel Abstraction for sending audio back to the caller
   * @param businessId   Business this call belongs to (for transcript storage)
   * @param voiceEngine  AI conversation provider (injected — Phase 3)
   * @param caller       Caller phone number or identifier
   * @param language     BCP-47 language tag for this session
   */
  constructor(
    callSid: string,
    audioChannel: AudioChannel,
    businessId: string,
    voiceEngine: VoiceEngine,
    caller: string = "unknown",
    language: string
  ) {
    this.sessionId   = callSid;
    this.callSid     = callSid;
    this.audioChannel = audioChannel;
    this.businessId  = businessId;
    this.voiceEngine = voiceEngine;
    this.caller   = caller;
    this.language = language;
    this.openai = new OpenAI({ apiKey: config.OPENAI_API_KEY });

    this.metricsTracker = new CallMetricsTracker(callSid, businessId, language);

    this.interruptionManager = new InterruptionManager(
      audioChannel,
      callSid,
      () => {
        this.metricsTracker.incrementInterruptions();
        this.setState("USER_SPEAKING");
        this.aiSpeakingTriggered = false;
      }
    );

    // Per-session child logger — callId, businessId, and caller are
    // bound to every log entry from this session automatically.
    this.log = createLogger("CALL").child({ callId: callSid, businessId, caller });
    this.log.info("New call session created", { language });
  }

  // ── Initialize ──────────────────────────────────────────────

  /**
   * Connect the voice engine and register event callbacks.
   * The state machine is driven by the engine's lifecycle events.
   */
  async initialize(): Promise<void> {
    this.setState("CONNECTING");

    await this.voiceEngine.connect({
      // Outbound audio: AI -> AudioChannel -> Caller
      // Transition to AI_SPEAKING on first audio chunk per response.
      onAudioDelta: (base64Audio) => {
        if (!this.aiSpeakingTriggered) {
          this.aiSpeakingTriggered = true;
          this.setState("AI_SPEAKING");
        }
        this.audioChannel.sendAudio(base64Audio);
      },

      onTranscript: (text, role) => {
        this.transcriptHistory.push({ role, content: text });
        void upsertTranscript(
          this.sessionId,
          this.callSid,
          { role, content: text },
          this.businessId
        );
      },

      onError: (err) => {
        this.setState("ERROR");
        this.log.error("Voice engine error", { error: err.message });
      },

      // ── Lifecycle → state transitions ──────────────────
      onSessionReady: () => {
        this.setState("LISTENING");
      },

      onSpeechStarted: () => {
        // Delegate barge-in coordination to InterruptionManager
        this.interruptionManager.handleUserBargeIn();
      },

      onSpeechStopped: () => {
        this.setState("THINKING");
      },

      onResponseDone: () => {
        // Full response turn complete (audio + any tool calls).
        // Return to LISTENING unless the session is already ending.
        this.aiSpeakingTriggered = false;
        if (
          this.state !== "ENDING" &&
          this.state !== "ENDED" &&
          this.state !== "ERROR"
        ) {
          this.setState("LISTENING");
        }
      },
    });

    this.log.info("Session initialized");
  }

  // ── Inbound audio ───────────────────────────────────────────

  /**
   * Forward a base64-encoded g711_ulaw audio chunk from the caller
   * to the voice engine for processing.
   *
   * Called by the TelephonyProvider on each audio frame.
   */
  receiveAudio(base64Audio: string): void {
    this.voiceEngine.sendAudio(base64Audio);
  }

  // ── State observers ─────────────────────────────────────────

  getState(): CallSessionState {
    return this.state;
  }

  /** Serializable snapshot — safe to log or pass to observability (Phase 13). */
  getInfo(): CallSessionInfo {
    return {
      callId:     this.callSid,
      businessId: this.businessId,
      caller:     this.caller,
      language:   this.language,
      state:      this.state,
      metadata:   { ...this.metadata },
      startedAt:  this.startedAt,
    };
  }

  // ── Cleanup ─────────────────────────────────────────────────

  async end(): Promise<void> {
    if (this.isEnded) return;
    this.isEnded = true;
    this.setState("ENDING");

    this.voiceEngine.disconnect();

    const durationSeconds = Math.floor(
      (Date.now() - this.startedAt.getTime()) / 1000
    );
    void finalizeTranscript(this.sessionId, durationSeconds, true);

    this.metricsTracker.recordFinalSummary(durationSeconds, "completed");

    // Asynchronous post-call processing (CRM extraction & SMS follow-up)
    void this.processPostCallAutomations(durationSeconds);

    this.setState("ENDED");
    this.log.info("Session ended", { durationSeconds });
  }

  // ── Post-Call CRM & Messaging Automations ────────────────────

  private async processPostCallAutomations(durationSeconds: number): Promise<void> {
    if (this.transcriptHistory.length === 0) return;

    try {
      this.log.info("Starting post-call AI analysis & CRM automations");

      const conversationText = this.transcriptHistory
        .map((t) => `${t.role.toUpperCase()}: ${t.content}`)
        .join("\n");

      const completion = await this.openai.chat.completions.create({
        model: "gpt-4o-mini",
        messages: [
          {
            role: "system",
            content:
              "You are an AI post-call analysis assistant. Analyze the conversation transcript and return a JSON object with:\n" +
              "- summary: string (concise 1-2 sentence summary of what caller wanted and what happened)\n" +
              "- sentiment: 'positive' | 'neutral' | 'negative'\n" +
              "- bookingConfirmed: boolean (true if an appointment or room booking was requested or confirmed)\n" +
              "- followUpSmsNeeded: boolean (true if user requested confirmation or booking occurred)\n" +
              "- smsMessage: string (a friendly, polite SMS message summarizing booking or thanking them for calling). Format response as valid JSON only.",
          },
          {
            role: "user",
            content: `Conversation transcript (${durationSeconds} seconds):\n${conversationText}`,
          },
        ],
        response_format: { type: "json_object" },
      });

      const rawJson = completion.choices[0]?.message?.content || "{}";
      const analysis = JSON.parse(rawJson) as {
        summary?: string;
        sentiment?: string;
        bookingConfirmed?: boolean;
        followUpSmsNeeded?: boolean;
        smsMessage?: string;
      };

      this.log.info("Post-call analysis complete", {
        summary: analysis.summary,
        sentiment: analysis.sentiment,
        bookingConfirmed: analysis.bookingConfirmed,
      });

      // If booking confirmed or follow-up SMS needed, dispatch SMS to caller
      if (
        (analysis.bookingConfirmed || analysis.followUpSmsNeeded) &&
        analysis.smsMessage &&
        this.caller.startsWith("+") &&
        this.caller !== "unknown"
      ) {
        this.log.info("Dispatching post-call confirmation SMS to caller", { to: this.caller });
        try {
          const messageId = await messagingProvider.sendSms(
            this.businessId,
            this.caller,
            analysis.smsMessage
          );
          this.log.info("Post-call SMS dispatched successfully", { messageId, to: this.caller });
        } catch (smsErr) {
          this.log.warn("Failed to dispatch post-call SMS", { error: String(smsErr) });
        }
      }
    } catch (err) {
      this.log.warn("Post-call automation error", { error: String(err) });
    }
  }

  // ── Private helpers ─────────────────────────────────────────

  private setState(next: CallSessionState): void {
    const prev = this.state;
    this.state = next;
    if (prev !== next) {
      this.log.info("State transition", { from: prev, to: next });
    }
  }
}

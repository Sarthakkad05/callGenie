import WebSocket from "ws";
import { config } from "../config/index.js";
import { buildSessionConfig } from "./sessionConfig.js";
import { handleToolCall } from "./toolRegistry.js";
import { createLogger, type Logger } from "../logger.js";

// ============================================================
// RealtimeClient — manages one GPT-4o Realtime WebSocket session
// GA API: wss://api.openai.com/v1/realtime (NO OpenAI-Beta header)
// GA event names differ from preview — verified via debug logging:
//   response.output_audio.delta      (was: response.audio.delta)
//   response.output_audio_transcript.delta/done (was: response.audio_transcript.*)
// ============================================================

export interface RealtimeClientOptions {
  sessionId: string;
  businessId: string;
  sessionConfig: object;
  onAudioDelta: (base64Audio: string) => void;
  onTranscript?: (text: string, role: "user" | "assistant") => void;
  onError?: (error: Error) => void;
  // ── Lifecycle hooks for session state tracking (Phase 2) ────
  /** Called once when the Realtime API session is fully configured and ready. */
  onSessionReady?: () => void;
  /** Called when VAD detects the caller has started speaking. */
  onSpeechStarted?: () => void;
  /** Called when VAD detects the caller has stopped speaking. */
  onSpeechStopped?: () => void;
  /** Called when the AI has finished generating its full response. */
  onResponseDone?: () => void;
}

export class RealtimeClient {
  private ws: WebSocket | null = null;
  private readonly log: Logger;
  private sessionId: string;
  private businessId: string;
  private sessionConfig: object;
  private onAudioDelta: (base64Audio: string) => void;
  private onTranscript: (text: string, role: "user" | "assistant") => void;
  private onError: (error: Error) => void;
  private onSessionReady: () => void;
  private onSpeechStarted: () => void;
  private onSpeechStopped: () => void;
  private onResponseDone: () => void;
  private connected: boolean = false;
  private assistantTranscriptBuffer: string = "";

  constructor(options: RealtimeClientOptions) {
    this.sessionId = options.sessionId;
    this.businessId = options.businessId;
    this.log = createLogger("REALTIME").child({ callId: options.sessionId, businessId: options.businessId });
    this.sessionConfig = options.sessionConfig;
    this.onAudioDelta = options.onAudioDelta;
    this.onTranscript = options.onTranscript ?? (() => {});
    this.onError = options.onError ?? ((err) => this.log.error("Realtime error", { error: err.message }));
    this.onSessionReady  = options.onSessionReady  ?? (() => {});
    this.onSpeechStarted = options.onSpeechStarted ?? (() => {});
    this.onSpeechStopped = options.onSpeechStopped ?? (() => {});
    this.onResponseDone  = options.onResponseDone  ?? (() => {});
  }

  async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      const url = `wss://api.openai.com/v1/realtime?model=${config.OPENAI_REALTIME_MODEL}`;

      // GA API: Authorization header only — NO OpenAI-Beta header
      this.ws = new WebSocket(url, {
        headers: {
          Authorization: `Bearer ${config.OPENAI_API_KEY}`,
        },
      });

      this.ws.on("open", () => {
        this.connected = true;
        this.log.info("Connected to OpenAI Realtime");

        // Configure the session immediately on open
        this.send({
          type: "session.update",
          session: this.sessionConfig,
        });

        resolve();
      });

      this.ws.on("message", (rawData: Buffer | string) => {
        let event: Record<string, unknown>;
        try {
          event = JSON.parse(
            rawData instanceof Buffer ? rawData.toString("utf8") : String(rawData)
          ) as Record<string, unknown>;
        } catch {
          this.log.warn("Failed to parse message from OpenAI");
          return;
        }

        this.handleEvent(event);
      });

      this.ws.on("close", () => {
        this.connected = false;
        this.log.info("Disconnected from OpenAI Realtime");
      });

      this.ws.on("error", (err: Error) => {
        this.log.error("WebSocket error", { error: err.message });
        this.onError(err);
        if (!this.connected) {
          reject(err);
        }
      });
    });
  }

  // ── Event dispatcher ──────────────────────────────────────

  private handleEvent(event: Record<string, unknown>): void {
    const type = event["type"] as string;

    switch (type) {
      // ── Session lifecycle ──────────────────────────────────
      case "session.created":
        this.log.debug("Session created");
        break;

      case "session.updated":
        this.log.debug("Session ready");
        this.onSessionReady();
        break;

      // ── Speech detection ───────────────────────────────────
      case "input_audio_buffer.speech_started":
        this.log.debug("Speech detected");
        this.onSpeechStarted();
        break;

      case "input_audio_buffer.speech_stopped":
        this.log.debug("Speech ended");
        this.onSpeechStopped();
        break;

      // ── User input transcript (STT) ────────────────────────
      case "conversation.item.input_audio_transcription.completed": {
        const transcript = (event["transcript"] as string) ?? "";
        if (transcript.trim()) {
          this.log.debug("User said", { transcript });
          this.onTranscript(transcript, "user");
        }
        break;
      }

      // ── Audio output (GA event names) ──────────────────────
      // GA API uses response.output_audio.delta (not response.audio.delta)
      case "response.output_audio.delta": {
        const delta = event["delta"] as string;
        if (delta) {
          this.onAudioDelta(delta);
        }
        break;
      }

      // ── Assistant transcript (GA event names) ─────────────
      // GA API uses response.output_audio_transcript.delta/.done
      case "response.output_audio_transcript.delta": {
        const delta = event["delta"] as string;
        if (delta) {
          this.assistantTranscriptBuffer += delta;
        }
        break;
      }

      case "response.output_audio_transcript.done": {
        const transcript = this.assistantTranscriptBuffer.trim();
        this.assistantTranscriptBuffer = "";
        if (transcript) {
          this.log.debug("Aria said", { transcript });
          this.onTranscript(transcript, "assistant");
        }
        break;
      }

      // ── Tool calls ─────────────────────────────────────────
      case "response.function_call_arguments.done": {
        const callId = event["call_id"] as string;
        const name = event["name"] as string;
        const argsStr = event["arguments"] as string;

        let args: Record<string, unknown>;
        try {
          args = JSON.parse(argsStr) as Record<string, unknown>;
        } catch {
          this.log.error("Failed to parse tool args", { tool: name });
          args = {};
        }

        void this.dispatchToolCall(callId, name, args);
        break;
      }

      // ── Errors ─────────────────────────────────────────────
      case "error": {
        const errorObj = event["error"] as Record<string, unknown>;
        this.log.error("Realtime API error", { apiError: errorObj });
        break;
      }

      // ── Silently ignore known-but-unneeded events ──────────
      case "conversation.item.added":
      case "conversation.item.done":
      case "response.created":
      case "response.output_item.added":
      case "response.output_item.done":
      case "response.content_part.added":
      case "response.content_part.done":
      case "response.output_audio.done":
      case "response.function_call_arguments.delta":   // streaming arg chunks — only .done matters
      case "rate_limits.updated":
        break;

      // ── Response lifecycle ─────────────────────────────────
      case "response.done":
        // AI has finished its full response turn (audio + any tool calls done).
        // Signal back to CallSession so it can transition to LISTENING.
        this.onResponseDone();
        break;

      default:
        // Log truly unexpected events for debugging
        this.log.debug("Unhandled event", { type });
        break;
    }
  }

  // ── Tool call dispatch ─────────────────────────────────────

  private async dispatchToolCall(
    callId: string,
    name: string,
    args: Record<string, unknown>
  ): Promise<void> {
    const result = await handleToolCall(name, args, this.businessId);

    // Return the tool result to the Realtime API
    this.send({
      type: "conversation.item.create",
      item: {
        type: "function_call_output",
        call_id: callId,
        output: result,
      },
    });

    // Trigger Aria's verbal response to the tool result
    this.send({ type: "response.create" });
  }

  // ── Public API ─────────────────────────────────────────────

  /**
   * Send a base64-encoded audio chunk from Twilio to the Realtime API.
   * Both Twilio and the GA Realtime API use audio/pcmu (g711 mulaw) —
   * no format conversion needed at all.
   */
  sendAudio(base64Audio: string): void {
    if (!this.connected) return;
    this.send({
      type: "input_audio_buffer.append",
      audio: base64Audio,
    });
  }

  /**
   * Send a text message — CLI mode only.
   */
  sendText(text: string): void {
    if (!this.connected) return;

    this.send({
      type: "conversation.item.create",
      item: {
        type: "message",
        role: "user",
        content: [{ type: "input_text", text }],
      },
    });

    this.send({ type: "response.create" });
  }

  /**
   * Cleanly close the Realtime session.
   */
  disconnect(): void {
    if (!this.connected || !this.ws) return;
    this.send({ type: "input_audio_buffer.clear" });
    this.ws.close();
    this.connected = false;
    this.log.info("Session ended");
  }

  // ── Internal helpers ───────────────────────────────────────

  private send(event: object): void {
    if (!this.ws || !this.connected) return;
    if (this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify(event));
  }
}

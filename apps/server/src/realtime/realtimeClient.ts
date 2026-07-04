import WebSocket from "ws";
import { config } from "../config/index.js";
import { buildSessionConfig } from "./sessionConfig.js";
import { handleToolCall } from "./toolRegistry.js";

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
}

export class RealtimeClient {
  private ws: WebSocket | null = null;
  private sessionId: string;
  private businessId: string;
  private sessionConfig: object;
  private onAudioDelta: (base64Audio: string) => void;
  private onTranscript: (text: string, role: "user" | "assistant") => void;
  private onError: (error: Error) => void;
  private connected: boolean = false;
  private assistantTranscriptBuffer: string = "";

  constructor(options: RealtimeClientOptions) {
    this.sessionId = options.sessionId;
    this.businessId = options.businessId;
    this.sessionConfig = options.sessionConfig;
    this.onAudioDelta = options.onAudioDelta;
    this.onTranscript = options.onTranscript ?? (() => {});
    this.onError = options.onError ?? ((err) => console.error("[REALTIME ERROR]", err));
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
        console.log(`[REALTIME] Connected (session: ${this.sessionId})`);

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
          console.warn("[REALTIME] Failed to parse message");
          return;
        }

        this.handleEvent(event);
      });

      this.ws.on("close", () => {
        this.connected = false;
        console.log(`[REALTIME] Disconnected (session: ${this.sessionId})`);
      });

      this.ws.on("error", (err: Error) => {
        console.error(`[REALTIME ERROR]`, err.message);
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
        console.log("[REALTIME] Session created");
        break;

      case "session.updated":
        console.log("[REALTIME] Session ready");
        break;

      // ── Speech detection ───────────────────────────────────
      case "input_audio_buffer.speech_started":
        console.log("[REALTIME] Speech detected");
        break;

      case "input_audio_buffer.speech_stopped":
        console.log("[REALTIME] Speech ended");
        break;

      // ── User input transcript (STT) ────────────────────────
      case "conversation.item.input_audio_transcription.completed": {
        const transcript = (event["transcript"] as string) ?? "";
        if (transcript.trim()) {
          console.log(`[REALTIME] User said: "${transcript}"`);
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
          console.log(`[REALTIME] Aria said: "${transcript}"`);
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
          console.error(`[REALTIME] Failed to parse tool args for ${name}`);
          args = {};
        }

        void this.dispatchToolCall(callId, name, args);
        break;
      }

      // ── Errors ─────────────────────────────────────────────
      case "error": {
        const errorObj = event["error"] as Record<string, unknown>;
        console.error(`[REALTIME ERROR]`, JSON.stringify(errorObj));
        break;
      }

      // ── Silently ignore known-but-unneeded events ──────────
      case "conversation.item.added":
      case "conversation.item.done":
      case "response.created":
      case "response.done":
      case "response.output_item.added":
      case "response.output_item.done":
      case "response.content_part.added":
      case "response.content_part.done":
      case "response.output_audio.done":
      case "response.function_call_arguments.delta":   // streaming arg chunks — only .done matters
      case "rate_limits.updated":
        break;

      default:
        // Log truly unexpected events for debugging
        console.log(`[REALTIME] unhandled event: ${type}`);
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
    console.log(`[REALTIME] Session ended (${this.sessionId})`);
  }

  // ── Internal helpers ───────────────────────────────────────

  private send(event: object): void {
    if (!this.ws || !this.connected) return;
    if (this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify(event));
  }
}

// ============================================================
// callSession.ts — manages one complete phone call via Realtime API
// Twilio g711_ulaw ↔ GPT-4o Realtime API g711_ulaw (no conversion)
// ============================================================

import type { WebSocket } from "ws";
import { RealtimeClient } from "../realtime/realtimeClient.js";
import { upsertTranscript, finalizeTranscript } from "../db/transcripts.js";
import { Business } from "../db/businesses.js";
import { buildSessionConfig } from "../realtime/sessionConfig.js";

// ── Twilio media stream message shapes ─────────────────────

interface TwilioStartEvent {
  event: "start";
  start: {
    callSid: string;
    streamSid: string;
    accountSid: string;
  };
}

interface TwilioMediaEvent {
  event: "media";
  media: {
    payload: string; // base64-encoded g711_ulaw audio
    track: string;
    chunk: string;
    timestamp: string;
  };
}

interface TwilioStopEvent {
  event: "stop";
  stop: {
    callSid: string;
    streamSid: string;
  };
}

type TwilioMessage =
  | { event: "connected" }
  | TwilioStartEvent
  | TwilioMediaEvent
  | TwilioStopEvent;

// ============================================================
// CallSession
// ============================================================

export class CallSession {
  private realtimeClient: RealtimeClient;
  private twilioWs: WebSocket;
  private streamSid: string = "";
  private sessionId: string;
  private businessId: string;
  private callSid: string;
  private startTime: number = Date.now();
  private isEnded: boolean = false;

  constructor(callSid: string, twilioWs: WebSocket, business: Business) {
    this.sessionId = callSid;
    this.callSid = callSid;
    this.twilioWs = twilioWs;
    this.businessId = business.id;

    this.realtimeClient = new RealtimeClient({
      sessionId: callSid,
      businessId: business.id,
      sessionConfig: buildSessionConfig(business),

      // Realtime API outputs g711_ulaw — Twilio accepts it directly
      // No ffmpeg, no conversion, zero latency overhead
      onAudioDelta: (base64Audio) => this.sendAudioToTwilio(base64Audio),

      onTranscript: (text, role) => {
        void upsertTranscript(this.sessionId, this.callSid, { role, content: text }, this.businessId);
      },

      onError: (err) => {
        console.error(`[CALL] Realtime error for ${callSid}:`, err.message);
      },
    });

    console.log(`[CALL] New call session: ${callSid}`);
  }

  // ── Initialize ──────────────────────────────────────────────

  async initialize(): Promise<void> {
    await this.realtimeClient.connect();
    console.log(`[CALL] Session initialized: ${this.callSid}`);
  }

  // ── Twilio message router ───────────────────────────────────

  async handleMediaMessage(rawMessage: string): Promise<void> {
    let msg: TwilioMessage;
    try {
      msg = JSON.parse(rawMessage) as TwilioMessage;
    } catch {
      console.warn("[CALL] Failed to parse Twilio message:", rawMessage.slice(0, 80));
      return;
    }

    switch (msg.event) {
      case "start": {
        this.streamSid = msg.start.streamSid;
        console.log(`[CALL] Stream started: ${this.streamSid}`);
        break;
      }

      case "media": {
        // Pass Twilio's g711_ulaw audio directly to Realtime API
        // Both sides use the same format — no decoding/encoding needed
        this.realtimeClient.sendAudio(msg.media.payload);
        break;
      }

      case "stop": {
        console.log(`[CALL] Stream stopped`);
        await this.end();
        break;
      }
    }
  }

  // ── Send Realtime audio back to Twilio ─────────────────────

  /**
   * Forwards a base64-encoded g711_ulaw audio chunk from the
   * Realtime API directly to the Twilio Media Stream WebSocket.
   * No conversion needed — both use the same format.
   */
  private sendAudioToTwilio(base64Audio: string): void {
    if (this.isEnded || !this.streamSid) return;
    if (this.twilioWs.readyState !== 1 /* OPEN */) return;

    const mediaMsg = JSON.stringify({
      event: "media",
      streamSid: this.streamSid,
      media: { payload: base64Audio },
    });

    this.twilioWs.send(mediaMsg);
  }

  // ── Cleanup ─────────────────────────────────────────────────

  async end(): Promise<void> {
    if (this.isEnded) return;
    this.isEnded = true;

    this.realtimeClient.disconnect();

    const durationSeconds = Math.floor((Date.now() - this.startTime) / 1000);
    void finalizeTranscript(this.sessionId, durationSeconds, true);

    console.log(`[CALL] Session ended: ${this.sessionId} (${durationSeconds}s)`);
  }
}

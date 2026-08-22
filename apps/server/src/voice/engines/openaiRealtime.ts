// ============================================================
// voice/engines/openaiRealtime.ts — OpenAIRealtimeEngine
//
// Implements VoiceEngine using the OpenAI GA Realtime API.
// Wraps RealtimeClient and adapts its callback-based interface
// to the VoiceEngine contract.
//
// This is the ONLY file in voice/ that imports RealtimeClient.
// CallSession and all business logic are completely unaware
// of OpenAI's specific API, wire format, or event names.
// ============================================================

import { RealtimeClient } from "../../realtime/realtimeClient.js";
import { buildSessionConfig } from "../../realtime/sessionConfig.js";
import type { Business } from "../../db/businesses.js";
import type { VoiceEngine, VoiceEngineCallbacks } from "../engine.js";

export class OpenAIRealtimeEngine implements VoiceEngine {
  private client: RealtimeClient | null = null;
  private readonly sessionId: string;
  private readonly businessId: string;
  private readonly sessionConfig: object;

  /**
   * @param callSid   Unique call identifier — passed through to OpenAI session
   * @param business  Business record — used to build the session config
   *                  (agent name, instructions, voice, tools, etc.)
   */
  constructor(callSid: string, business: Business) {
    this.sessionId = callSid;
    this.businessId = business.id;
    // Build the OpenAI session config from the business record.
    // This stays here, not in CallSession, because it is OpenAI-specific.
    this.sessionConfig = buildSessionConfig(business);
  }

  async connect(callbacks: VoiceEngineCallbacks): Promise<void> {
    this.client = new RealtimeClient({
      sessionId: this.sessionId,
      businessId: this.businessId,
      sessionConfig: this.sessionConfig,
      // Adapt VoiceEngineCallbacks to RealtimeClientOptions
      onAudioDelta:    callbacks.onAudioDelta,
      onTranscript:    callbacks.onTranscript,
      onError:         callbacks.onError,
      onSessionReady:  callbacks.onSessionReady,
      onSpeechStarted: callbacks.onSpeechStarted,
      onSpeechStopped: callbacks.onSpeechStopped,
      onResponseDone:  callbacks.onResponseDone,
    });
    await this.client.connect();
  }

  sendAudio(base64Audio: string): void {
    this.client?.sendAudio(base64Audio);
  }

  disconnect(): void {
    this.client?.disconnect();
    this.client = null;
  }
}

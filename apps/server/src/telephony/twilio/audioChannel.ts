// ============================================================
// telephony/twilio/audioChannel.ts — TwilioAudioChannel
//
// Implements AudioChannel for Twilio Media Streams.
// Hides the Twilio-specific wire format:
//   { event: "media", streamSid: "...", media: { payload: "<base64>" } }
//
// CallSession only ever sees AudioChannel.sendAudio(base64Audio)
// and has no knowledge of Twilio's JSON envelope.
// ============================================================

import type { WebSocket } from "ws";
import type { AudioChannel } from "../types.js";

export class TwilioAudioChannel implements AudioChannel {
  private streamSid: string = "";
  private isReady: boolean = false;

  constructor(private readonly ws: WebSocket) {}

  /**
   * Must be called once when the Twilio "start" event arrives.
   * The streamSid is required by Twilio to route outbound audio
   * to the correct media stream. Until this is called, sendAudio()
   * is a no-op.
   */
  setStreamSid(streamSid: string): void {
    this.streamSid = streamSid;
    this.isReady = true;
    console.log(`[TWILIO] AudioChannel ready — streamSid: ${streamSid}`);
  }

  /**
   * Send a base64-encoded g711_ulaw audio chunk to the caller via
   * the Twilio Media Stream WebSocket.
   *
   * Twilio accepts g711_ulaw (audio/pcmu) natively — the same format
   * the OpenAI Realtime API outputs — so no conversion is needed.
   */
  sendAudio(base64Audio: string): void {
    if (!this.isReady || !this.streamSid) return;
    if (this.ws.readyState !== 1 /* WebSocket.OPEN */) return;

    this.ws.send(
      JSON.stringify({
        event: "media",
        streamSid: this.streamSid,
        media: { payload: base64Audio },
      })
    );
  }

  /**
   * Instantly clear the outbound Twilio audio buffer.
   */
  clear(): void {
    if (!this.isReady || !this.streamSid) return;
    if (this.ws.readyState !== 1 /* WebSocket.OPEN */) return;

    this.ws.send(
      JSON.stringify({
        event: "clear",
        streamSid: this.streamSid,
      })
    );
  }
}

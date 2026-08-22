// ============================================================
// telephony/indian/audioChannel.ts — Indian Telephony AudioChannel
// ============================================================

import type { WebSocket } from "ws";
import type { AudioChannel } from "../types.js";
import { createLogger } from "../../logger.js";

const log = createLogger("INDIAN_AUDIO");

export class IndianAudioChannel implements AudioChannel {
  private socket: WebSocket;
  private streamId: string = "";

  constructor(socket: WebSocket) {
    this.socket = socket;
  }

  setStreamId(streamId: string): void {
    this.streamId = streamId;
  }

  sendAudio(base64Audio: string): void {
    if (this.socket.readyState !== 1 /* WebSocket.OPEN */) {
      log.warn("Attempted to send audio on closed Indian WebSocket");
      return;
    }

    // Format outbound frame for Indian SIP / WebSocket bridge
    const payload = JSON.stringify({
      event: "media",
      streamId: this.streamId,
      media: {
        payload: base64Audio, // g711_ulaw / pcm
      },
    });

    this.socket.send(payload);
  }

  clear(): void {
    if (this.socket.readyState !== 1) return;

    // Send clear / flush buffer signal to Indian SIP gateway for barge-in
    const payload = JSON.stringify({
      event: "clear",
      streamId: this.streamId,
    });

    this.socket.send(payload);
    log.info("Cleared Indian outbound audio buffer for barge-in");
  }
}

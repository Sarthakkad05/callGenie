// ============================================================
// telephony/audioProcessor.ts — Telephony Audio & Noise Processor
// ============================================================

import { mulawToLinear16 } from "./twilio/twiml.js";
import { createLogger } from "../logger.js";

const log = createLogger("AUDIO_PROC");

export interface AudioStats {
  rmsEnergy: number;
  isSilence: boolean;
  isClipped: boolean;
}

export class AudioProcessor {
  private static defaultRmsThreshold = 45; // Minimum energy threshold to filter out static/fan noise

  /**
   * Analyzes an 8kHz G.711 µ-law base64 audio frame.
   * Calculates RMS energy level and detects clipping/silence without resampling.
   */
  static analyzeFrame(base64Audio: string, rmsThreshold: number = this.defaultRmsThreshold): AudioStats {
    const rawBuffer = Buffer.from(base64Audio, "base64");
    if (rawBuffer.length === 0) {
      return { rmsEnergy: 0, isSilence: true, isClipped: false };
    }

    const pcmBuffer = mulawToLinear16(rawBuffer);
    let sumSquares = 0;
    let sampleCount = 0;
    let isClipped = false;

    for (let i = 0; i < pcmBuffer.length; i += 2) {
      const sample = pcmBuffer.readInt16LE(i);
      sumSquares += sample * sample;
      sampleCount++;

      if (Math.abs(sample) >= 32000) {
        isClipped = true;
      }
    }

    const rmsEnergy = Math.sqrt(sumSquares / Math.max(1, sampleCount));
    const isSilence = rmsEnergy < rmsThreshold;

    if (isClipped) {
      log.warn("Audio clipping detected on incoming frame", { rmsEnergy, sampleCount });
    }

    return { rmsEnergy, isSilence, isClipped };
  }
}

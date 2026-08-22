// ============================================================
// voice/interruptionManager.ts — Dedicated InterruptionManager
// ============================================================

import type { AudioChannel } from "../telephony/types.js";
import { createLogger } from "../logger.js";

const log = createLogger("INTERRUPTION");

export interface InterruptionOptions {
  cancelLLMStream?: () => void;
  cancelTTS?: () => void;
}

/**
 * InterruptionManager coordinates the barge-in sequence:
 * 
 *   AI SPEAKING -> User starts speaking -> STOP TTS -> CLEAR AUDIO QUEUE -> CANCEL LLM -> START NEW USER TURN
 */
export class InterruptionManager {
  private audioChannel: AudioChannel;
  private callSid: string;
  private onStateChange: () => void;

  constructor(audioChannel: AudioChannel, callSid: string, onStateChange: () => void) {
    this.audioChannel = audioChannel;
    this.callSid = callSid;
    this.onStateChange = onStateChange;
  }

  /**
   * Process a user barge-in event.
   * Instantly clears telephony outbound audio queues, cancels in-flight streams,
   * and transitions session state.
   */
  handleUserBargeIn(options?: InterruptionOptions): void {
    log.info("User barge-in event detected", { callId: this.callSid });

    // 1. Instantly clear outbound telephony audio queue (Twilio / Indian AudioChannel)
    this.audioChannel.clear();

    // 2. Cancel in-flight LLM stream if active
    if (options?.cancelLLMStream) {
      log.info("Cancelling in-flight LLM stream");
      options.cancelLLMStream();
    }

    // 3. Cancel in-flight TTS generation if active
    if (options?.cancelTTS) {
      log.info("Cancelling in-flight TTS synthesis");
      options.cancelTTS();
    }

    // 4. Update session state to USER_SPEAKING
    this.onStateChange();
  }
}

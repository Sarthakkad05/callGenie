// ============================================================
// voice/engine.ts — VoiceEngine interface
//
// A VoiceEngine handles the AI conversation layer.
// It is responsible for:
//   - Connecting to the AI provider (OpenAI Realtime, Sarvam, etc.)
//   - Streaming inbound g711_ulaw audio from the caller to the AI
//   - Firing events for outbound audio, transcripts, and lifecycle changes
//
// CallSession depends ONLY on this interface — it is completely
// decoupled from OpenAI, Sarvam, or any concrete provider.
//
// To add a new engine (e.g. Sarvam speech-to-speech):
//   1. Create SarvamVoiceEngine implements VoiceEngine
//   2. Inject it into CallSession at construction — nothing else changes
// ============================================================

/**
 * Callbacks that CallSession registers with the VoiceEngine.
 * The engine fires these to notify the session of audio, transcripts,
 * and lifecycle events — without the session needing to know what
 * provider is on the other side.
 */
export interface VoiceEngineCallbacks {
  /** Called with each base64-encoded g711_ulaw audio chunk from the AI. */
  onAudioDelta: (base64Audio: string) => void;
  /** Called when a transcript segment is ready (user STT or assistant TTS). */
  onTranscript?: (text: string, role: "user" | "assistant") => void;
  /** Called on unrecoverable engine errors. */
  onError?: (err: Error) => void;
  /** Called once when the engine is fully configured and ready to receive audio. */
  onSessionReady?: () => void;
  /** Called when the engine's VAD detects the caller has started speaking. */
  onSpeechStarted?: () => void;
  /** Called when the engine's VAD detects the caller has stopped speaking. */
  onSpeechStopped?: () => void;
  /** Called when the AI has finished its complete response (audio + tool calls). */
  onResponseDone?: () => void;
}

/**
 * VoiceEngine abstracts the AI conversation provider.
 *
 * The interface is intentionally minimal — connect, send audio, disconnect.
 * All provider complexity (session config, model selection, VAD tuning,
 * tool dispatch) lives inside the concrete implementation.
 */
export interface VoiceEngine {
  /**
   * Connect to the AI provider and register event callbacks.
   * Must be awaited before sendAudio() is called.
   */
  connect(callbacks: VoiceEngineCallbacks): Promise<void>;

  /**
   * Forward a base64-encoded g711_ulaw audio chunk from the caller
   * to the AI provider. Safe to call immediately after connect() resolves.
   */
  sendAudio(base64Audio: string): void;

  /**
   * Disconnect from the AI provider and release all resources.
   * Safe to call multiple times.
   */
  disconnect(): void;
}

// ============================================================
// voice/engines/sarvamEngine.ts — Streaming SarvamVoiceEngine
//
// Implements VoiceEngine using a low-latency streaming pipeline:
//   Saaras STT -> Streaming LLM (with Tool Calling) -> Sentence Chunking -> Bulbul Streaming TTS
// ============================================================

import OpenAI from "openai";
import type { ChatCompletionMessageParam, ChatCompletionChunk } from "openai/resources/chat/completions";
import type { VoiceEngine, VoiceEngineCallbacks } from "../engine.js";
import type { Business } from "../../db/businesses.js";
import { buildSystemPrompt } from "../promptBuilder.js";
import { SentenceChunker } from "./sentenceChunker.js";
import { chatCompletionTools } from "../../tools/index.js";
import { handleToolCall } from "../../realtime/toolRegistry.js";
import { detectLanguageFromTranscript, type SupportedLanguage } from "../languageResolver.js";
import { config } from "../../config/index.js";
import { createLogger } from "../../logger.js";
import { AudioProcessor } from "../../telephony/audioProcessor.js";
import { mulawToLinear16, linear16ToMulaw, createWavHeader } from "../../telephony/twilio/twiml.js";

const log = createLogger("SARVAM_STREAM");

export class SarvamVoiceEngine implements VoiceEngine {
  private readonly callSid: string;
  private readonly business: Business;
  private callbacks: VoiceEngineCallbacks | null = null;
  private openai: OpenAI;
  private isConnected: boolean = false;
  
  private audioChunksBuffer: Buffer[] = [];
  private silenceFramesCount: number = 0;
  private isSpeaking: boolean = false;
  private isProcessingTurn: boolean = false;
  private isInterrupted: boolean = false;
  private messages: ChatCompletionMessageParam[] = [];
  private activeLanguage: SupportedLanguage = "hi-IN";

  constructor(callSid: string, business: Business) {
    this.callSid = callSid;
    this.business = business;
    this.openai = new OpenAI({ apiKey: config.OPENAI_API_KEY });
  }

  async connect(callbacks: VoiceEngineCallbacks): Promise<void> {
    this.callbacks = callbacks;
    this.isConnected = true;
    log.info("Streaming SarvamVoiceEngine connected", {
      callSid: this.callSid,
      businessId: this.business.id,
      sarvamKeyConfigured: !!config.SARVAM_API_KEY,
    });

    if (callbacks.onSessionReady) {
      callbacks.onSessionReady();
    }
  }

  sendAudio(base64Audio: string): void {
    if (!this.isConnected || !this.callbacks || this.isProcessingTurn) return;

    const stats = AudioProcessor.analyzeFrame(base64Audio);
    const rawBuffer = Buffer.from(base64Audio, "base64");
    this.audioChunksBuffer.push(rawBuffer);

    if (!stats.isSilence) {
      if (!this.isSpeaking) {
        this.isSpeaking = true;
        this.isInterrupted = true; // Flag to stop any ongoing TTS playbacks
        if (this.callbacks.onSpeechStarted) this.callbacks.onSpeechStarted();
      }
      this.silenceFramesCount = 0;
    } else {
      if (this.isSpeaking) {
        this.silenceFramesCount++;
        // 15 frames * 20ms = 300ms of silence for fast, natural turn-taking
        if (this.silenceFramesCount >= 15) {
          this.isSpeaking = false;
          if (this.callbacks.onSpeechStopped) this.callbacks.onSpeechStopped();
          
          const bufferToProcess = Buffer.concat(this.audioChunksBuffer);
          this.audioChunksBuffer = [];
          this.silenceFramesCount = 0;
          this.isInterrupted = false;
          
          void this.processStreamingTurn(bufferToProcess);
        }
      } else {
        // Keep a rolling buffer of 35 frames (700ms) to capture pre-speech onset
        if (this.audioChunksBuffer.length > 35) {
          this.audioChunksBuffer.shift();
        }
      }
    }
  }

  private async processStreamingTurn(mulawBuffer: Buffer): Promise<void> {
    if (!this.callbacks) return;
    this.isProcessingTurn = true;

    const turnStartTime = Date.now();
    let ttfaMs: number | null = null;

    try {
      // ── 1. Saaras STT Stream Result ─────────────────────────
      const pcmBuffer = mulawToLinear16(mulawBuffer);
      const wavHeader = createWavHeader(pcmBuffer.length, 8000);
      const wavBuffer = Buffer.concat([wavHeader, pcmBuffer]);

      const formData = new FormData();
      formData.append("file", new Blob([wavBuffer], { type: "audio/wav" }), "audio.wav");
      formData.append("model", "saaras:v3");
      formData.append("language_code", this.activeLanguage === "mr-IN" ? "mr-IN" : "hi-IN");

      log.debug("Sending audio to Sarvam Saaras STT", { byteLength: wavBuffer.length });

      const sttResponse = await fetch("https://api.sarvam.ai/speech-to-text", {
        method: "POST",
        headers: {
          "api-subscription-key": config.SARVAM_API_KEY || "",
        },
        body: formData,
      });

      if (!sttResponse.ok) {
        throw new Error(`Saaras STT failed: ${sttResponse.statusText}`);
      }

      const sttData = (await sttResponse.json()) as any;
      const userText = sttData.transcript;

      const sttDoneTime = Date.now();
      log.info("Saaras STT transcript received", { userText, sttMs: sttDoneTime - turnStartTime });

      if (!userText || userText.trim().length === 0) {
        this.isProcessingTurn = false;
        return;
      }

      // Dynamic language detection from user transcript
      const detectedLang = detectLanguageFromTranscript(userText);
      if (detectedLang) {
        this.activeLanguage = detectedLang;
        log.debug("Detected language from caller turn", { language: detectedLang });
      }

      if (this.callbacks.onTranscript) {
        this.callbacks.onTranscript(userText, "user");
      }
      this.messages.push({ role: "user", content: userText });

      // ── 2. Initialize System Prompt ─────────────────────────
      if (this.messages.length === 1 || this.messages[0]?.role !== "system") {
        const systemPrompt = buildSystemPrompt(this.business);
        this.messages.unshift({ role: "system", content: systemPrompt });
      }

      // ── 3. TTS Playback Queue Helper ────────────────────────
      const sentenceQueue: string[] = [];
      let isPlaying = false;

      const playNextSentence = async () => {
        if (isPlaying || sentenceQueue.length === 0 || this.isInterrupted) return;
        isPlaying = true;
        const sentence = sentenceQueue.shift()!;
        
        try {
          const speakerVoice = this.business.agent_voice === "female" ? "shruti" : "shubh";
          const ttsResponse = await fetch("https://api.sarvam.ai/text-to-speech", {
            method: "POST",
            headers: {
              "api-subscription-key": config.SARVAM_API_KEY || "",
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              text: sentence,
              language_code: this.activeLanguage === "mr-IN" ? "mr-IN" : "hi-IN",
              speaker: speakerVoice,
              model: "bulbul:v3",
              sample_rate: 8000,
            }),
          });
          
          if (ttsResponse.ok && !this.isInterrupted) {
            const ttsData = (await ttsResponse.json()) as any;
            const base64Audio = ttsData.audios?.[0];
            if (base64Audio) {
              if (ttfaMs === null) {
                ttfaMs = Date.now() - turnStartTime;
                log.info("Sarvam streaming TTFA reached", { ttfaMs });
              }
              const ttsBuffer = Buffer.from(base64Audio, "base64");
              let pcmData = ttsBuffer;
              // Strip WAV header if present
              if (ttsBuffer.length > 44 && ttsBuffer.toString("utf8", 0, 4) === "RIFF") {
                pcmData = ttsBuffer.subarray(44);
              }
              const mulawData = linear16ToMulaw(pcmData);
              if (!this.isInterrupted && this.callbacks?.onAudioDelta) {
                this.callbacks.onAudioDelta(mulawData.toString("base64"));
              }
            }
          }
        } catch (e) {
          log.error("TTS error", { error: String(e) });
        }
        
        isPlaying = false;
        if (!this.isInterrupted) {
          void playNextSentence();
        }
      };

      const chunker = new SentenceChunker((sentenceChunk) => {
        if (!this.callbacks || this.isInterrupted) return;
        sentenceQueue.push(sentenceChunk);
        void playNextSentence();
      });

      // ── 4. Streaming LLM with Function Calling Loop ─────────
      const llmModel = config.LLM_MODEL || "gpt-4o-mini";
      let executeToolLoop = true;
      let fullAssistantResponse = "";

      while (executeToolLoop && !this.isInterrupted) {
        const stream = await this.openai.chat.completions.create({
          model: llmModel,
          messages: this.messages,
          tools: chatCompletionTools,
          tool_choice: "auto",
          stream: true,
        });

        let toolCallsMap: Record<number, { id: string; name: string; arguments: string }> = {};
        let turnHasToolCalls = false;
        let turnContent = "";

        for await (const chunk of stream as AsyncIterable<ChatCompletionChunk>) {
          if (this.isInterrupted) break;

          const delta = chunk.choices[0]?.delta;
          if (!delta) continue;

          // Collect streaming text
          if (delta.content) {
            turnContent += delta.content;
            fullAssistantResponse += delta.content;
            chunker.push(delta.content);
          }

          // Collect streaming tool calls
          if (delta.tool_calls && delta.tool_calls.length > 0) {
            turnHasToolCalls = true;
            for (const tc of delta.tool_calls) {
              const idx = tc.index;
              if (!toolCallsMap[idx]) {
                toolCallsMap[idx] = {
                  id: tc.id || `call_${Date.now()}_${idx}`,
                  name: tc.function?.name || "",
                  arguments: tc.function?.arguments || "",
                };
              } else {
                if (tc.function?.name) toolCallsMap[idx].name += tc.function.name;
                if (tc.function?.arguments) toolCallsMap[idx].arguments += tc.function.arguments;
              }
            }
          }
        }

        if (turnHasToolCalls && !this.isInterrupted) {
          // Add assistant message with tool calls to conversation history
          const formattedToolCalls = Object.values(toolCallsMap).map((tc) => ({
            id: tc.id,
            type: "function" as const,
            function: {
              name: tc.name,
              arguments: tc.arguments,
            },
          }));

          this.messages.push({
            role: "assistant",
            content: turnContent || null,
            tool_calls: formattedToolCalls,
          });

          // Execute each tool call
          for (const tc of formattedToolCalls) {
            if (this.isInterrupted) break;
            let args: Record<string, unknown> = {};
            try {
              args = JSON.parse(tc.function.arguments || "{}");
            } catch {
              args = {};
            }

            log.info("Sarvam Engine executing tool", { tool: tc.function.name, args });
            const toolResult = await handleToolCall(tc.function.name, args, this.business.id);
            log.debug("Tool result received", { tool: tc.function.name, preview: toolResult.slice(0, 100) });

            this.messages.push({
              role: "tool",
              tool_call_id: tc.id,
              content: toolResult,
            });
          }

          // Loop again to stream the verbal follow-up based on tool outputs
          executeToolLoop = true;
        } else {
          // No more tool calls; verbal turn is complete
          executeToolLoop = false;
        }
      }

      if (!this.isInterrupted) {
        chunker.flush();
      }

      // Wait for in-flight TTS playback queue to drain
      while ((sentenceQueue.length > 0 || isPlaying) && !this.isInterrupted) {
        await new Promise((resolve) => setTimeout(resolve, 40));
      }

      const totalLatencyMs = Date.now() - turnStartTime;
      log.info("Streaming turn complete", {
        ttfaMs: ttfaMs ?? totalLatencyMs,
        totalLatencyMs,
        fullTextLength: fullAssistantResponse.length,
      });

      if (!this.isInterrupted && fullAssistantResponse.trim()) {
        if (this.callbacks.onTranscript) {
          this.callbacks.onTranscript(fullAssistantResponse, "assistant");
        }
        this.messages.push({ role: "assistant", content: fullAssistantResponse });

        if (this.callbacks.onResponseDone) {
          this.callbacks.onResponseDone();
        }
      }
    } catch (err) {
      log.error("Error in streaming Sarvam pipeline", { error: err instanceof Error ? err.message : String(err) });
      if (this.callbacks.onError) {
        this.callbacks.onError(err instanceof Error ? err : new Error(String(err)));
      }
    } finally {
      this.isProcessingTurn = false;
    }
  }

  disconnect(): void {
    this.isConnected = false;
    this.callbacks = null;
    this.audioChunksBuffer = [];
    this.isInterrupted = true;
    log.info("Streaming SarvamVoiceEngine disconnected", { callSid: this.callSid });
  }
}


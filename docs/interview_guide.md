# 🎯 CallGenie: Comprehensive Technical Interview Preparation Guide

This guide covers all possible interview questions about **CallGenie** across **System Architecture, Real-Time Audio Streaming, LLM & Tool Calling, RAG, Latency Optimization, Telephony, and Production Engineering**.

---

## 📌 1. Project Overview & Elevator Pitch

### Q1: What is CallGenie? How would you describe it in 30 seconds?
> **Answer:**
> CallGenie is an enterprise-grade, multimodal AI voice receptionist and telephony agent. It handles real-time inbound and outbound phone calls for businesses with sub-second latency. It features an **Intelligent Dual-Engine Architecture**:
> 1. **OpenAI GPT-Realtime** for native, ultra-low latency (<500ms) speech-to-speech conversations in English/international regions.
> 2. **Cascaded Sarvam AI Pipeline** (`Saaras STT -> gpt-4o-mini -> Bulbul TTS`) for high-fidelity native Indian regional languages (Hindi, Marathi, Gujarati, etc.) at ~10x lower cost.
> It supports live tool calling (calendar booking, slot checking), Hybrid RAG vector search, instant barge-in/interruption handling, and automated post-call CRM SMS messaging.

### Q2: What core problem does CallGenie solve?
> **Answer:**
> - Small & medium businesses miss 30–50% of inbound calls during peak hours or after-hours, losing revenue.
> - Traditional IVR trees ("Press 1 for sales") have horrible UX and high drop-off rates.
> - Existing voice bots suffer from high latency (>2–3s), unnatural interruptions, lack of native Indian dialect support, and high international telephony costs.

### Q3: What is the tech stack?
> **Answer:**
> - **Backend Server:** Node.js, TypeScript, Fastify, `@fastify/websocket`
> - **Voice & AI Engines:** OpenAI GA Realtime API (`gpt-realtime-mini`), Sarvam AI (`saaras:v3` STT, `bulbul:v3` TTS), OpenAI `gpt-4o-mini`, `text-embedding-3-small`
> - **Telephony:** Twilio PSTN & Media Streams (bidirectional G.711 $\mu$-law 8kHz WebSocket)
> - **Database & Vector RAG:** Supabase (PostgreSQL + `pgvector` with Reciprocal Rank Fusion)
> - **Frontend Dashboard:** Next.js 14, React, TailwindCSS, TanStack Query, Recharts
> - **Monorepo:** Turborepo, pnpm workspaces

---

## 🎙️ 2. Telephony & Audio Streaming Architecture

### Q4: How does audio stream between the caller and the AI server?
> **Answer:**
> - When a call arrives, Twilio hits our `POST /incoming-call` webhook.
> - The server generates a signed HMAC-SHA256 token and returns TwiML with `<Connect><Stream url="wss://.../media-stream?token=...">`.
> - Twilio establishes a full-duplex WebSocket connection streaming raw **8kHz G.711 $\mu$-law (`audio/pcmu`)** audio packets in 20ms chunks.
> - Our server forwards these audio packets directly to the voice engine without disk I/O.

### Q5: Why G.711 $\mu$-law (PCMU) at 8kHz?
> **Answer:**
> - G.711 $\mu$-law is the standard PSTN telephony codec worldwide.
> - 8,000 samples/sec at 8 bits/sample = 64 kbps stream.
> - OpenAI Realtime natively supports `audio/pcmu`, eliminating any transcoding CPU overhead between Twilio and OpenAI.

### Q6: How does audio format conversion work for Sarvam AI?
> **Answer:**
> - Sarvam's Saaras STT expects Linear16 PCM in a WAV envelope.
> - We decode incoming $\mu$-law bytes to 16-bit PCM using an ITU-T lookup table ([twiml.ts](file:///Users/sarthakkad/Desktop/projects/callGenie/apps/server/src/telephony/twilio/twiml.js)), prepend a 44-byte WAV header, and stream to Sarvam.
> - For output audio from Bulbul TTS (8kHz WAV), we strip the 44-byte header, transcode Linear16 PCM back to $\mu$-law, and send it to Twilio over WebSocket.

---

## ⚡ 3. Dual-Engine Architecture & Latency (Realtime vs Cascaded)

### Q7: Compare Native Speech-to-Speech (GPT-Realtime) vs Cascaded (STT $\rightarrow$ LLM $\rightarrow$ TTS).
> **Answer:**
> | Feature | OpenAI GPT-Realtime | Sarvam Cascaded (`Saaras -> LLM -> Bulbul`) |
> | :--- | :--- | :--- |
> | **Paradigm** | End-to-end Neural Speech-to-Speech | 3 decoupled stages (STT, LLM, TTS) |
> | **Latency (TTFA)** | ~300ms – 600ms | ~600ms – 1200ms |
> | **Indian Dialects** | Good English; accented on Hindi/Marathi | Native phonemes & accents (Shubh/Shruti) |
> | **Cost** | ~$0.06 – $0.30 / min | ~₹0.90 / min ($0.011 / min) — **~10x–25x cheaper** |
> | **Tool Calling** | Native session events | Streaming chat completion tool loop |

### Q8: How did you optimize Time-to-First-Audio (TTFA) in the cascaded pipeline to sub-700ms?
> **Answer:**
> 1. **Early-Clause Accelerated Chunking:** In `SentenceChunker`, the very first speech chunk is emitted on the first sub-clause (`,`, `;`, `:`, `-`, or 6+ chars), initiating TTS synthesis in ~200ms. Subsequent chunks use full sentence delimiters.
> 2. **`gpt-4o-mini` Migration:** Switched from `gpt-4o` to `gpt-4o-mini`, cutting LLM time-to-first-token from ~500ms to ~120ms.
> 3. **Silence Threshold Tuning:** Reduced turn-detection silence count from 500ms (25 frames) to 300ms (15 frames).
> 4. **Pipelined TTS Synthesis:** Synthesized next sentences in the queue while the current audio chunk is playing.

### Q9: How does the Intelligent Router choose which engine to use?
> **Answer:**
> In [intelligentRouter.ts](file:///Users/sarthakkad/Desktop/projects/callGenie/apps/server/src/voice/intelligentRouter.ts):
> 1. Checks explicit overrides (`VOICE_ENGINE=openai_realtime` or `sarvam`).
> 2. Inspects caller phone number:
>    - `+91` numbers or detected Hindi/Marathi $\rightarrow$ **Sarvam Engine** (native accents, Indian cost efficiency).
>    - International / US numbers $\rightarrow$ **OpenAI Realtime Engine** (ultra-low latency).

---

## 🛑 4. Interruption & Barge-In Engineering

### Q10: How does barge-in (user interruption) work? Why can't you just stop the LLM?
> **Answer:**
> - **The Problem:** Telephony providers (Twilio) buffer 500ms–1500ms of audio ahead of time. If you only stop the LLM, the caller's phone will keep playing buffered audio for another second, feeling unresponsive.
> - **The Solution (3-Step Coordination in [interruptionManager.ts](file:///Users/sarthakkad/Desktop/projects/callGenie/apps/server/src/voice/interruptionManager.ts)):**
>   1. **Twilio Buffer Flush:** Send a native `{"event": "clear", "streamSid": "..."}` frame over the WebSocket. Twilio instantly dumps its playback buffer (<20ms).
>   2. **Cancel Generation:** Set `isInterrupted = true`, breaking the streaming LLM loop and clearing the TTS queue.
>   3. **State Transition:** Transition session state from `AI_SPEAKING` to `USER_SPEAKING` and increment metrics.

### Q11: How do you detect when the user starts speaking?
> **Answer:**
> - **In OpenAI Realtime:** Uses OpenAI's server-side Neural VAD (`server_vad`) which emits `input_audio_buffer.speech_started`.
> - **In Sarvam Engine:** Uses local RMS energy analysis on 20ms incoming audio frames in [AudioProcessor.ts](file:///Users/sarthakkad/Desktop/projects/callGenie/apps/server/src/telephony/audioProcessor.ts) with an energy threshold of 45 to filter out static and background noise.

---

## 🛠️ 5. Tool Calling & Agentic Execution

### Q12: How does tool calling work during a live phone call?
> **Answer:**
> 1. User speaks: *"What times are open tomorrow for an Initial Consultation?"*
> 2. The LLM identifies function call intent (`checkAvailability`) and streams function name + JSON arguments.
> 3. The server intercepts the tool call, executes the async handler in [toolRegistry.ts](file:///Users/sarthakkad/Desktop/projects/callGenie/apps/server/src/realtime/toolRegistry.ts) (checking DB / Google Calendar API).
> 4. The tool returns results (e.g. `{"availableSlots": ["10:00 AM", "2:00 PM"]}`).
> 5. The server passes the result back to the model as a `tool` role message.
> 6. The model resumes streaming a natural verbal response to the caller.

### Q13: What tools are implemented in CallGenie?
> **Answer:**
> - `checkAvailability`: Checks open booking slots in database and Google Calendar.
> - `bookAppointment`: Creates a confirmed booking and updates calendar + DB.
> - `lookupCustomer`: Looks up existing customer records by phone number.
> - `search_knowledge_base`: Hybrid RAG vector search for business FAQs, prices, room rates, and policies.
> - `sendFollowUp`: Sends post-call SMS confirmations and reminders.

---

## 🔍 6. RAG, Vector Search & Knowledge Base

### Q14: How does RAG work in CallGenie?
> **Answer:**
> - Business documents (FAQs, pricing, hotel policies, menus) are chunked (500 chars, 50 overlap) and embedded using OpenAI `text-embedding-3-small` (1536 dimensions).
> - Vectors are stored in Supabase PostgreSQL using the **`pgvector`** extension in the `documents` table.
> - When a caller asks a factual question, the AI calls `search_knowledge_base`.

### Q15: What is Hybrid Search and why did you implement it?
> **Answer:**
> - **Why:** Pure vector search relies on semantic similarity and can miss exact numbers, room rates (e.g. *"Rs 2500"*), room codes, or strict policy dates. Keyword search excels at exact tokens but fails on paraphrasing.
> - **How it works:**
>   1. Runs vector cosine similarity search (`documents.embedding <=> query_embedding`).
>   2. Runs keyword text matching (`content.ilike` / full-text search).
>   3. Combines both result sets using **Reciprocal Rank Fusion (RRF)**:
>      $$RRF(d) = \sum \frac{1}{60 + rank_i(d)}$$
>   4. Returns top deduplicated, re-ranked document snippets to the LLM.

---

## 🌐 7. Indian Multilingual & Code-Switching

### Q16: How does CallGenie handle Hinglish and code-switching?
> **Answer:**
> - Sarvam's `saaras:v3` STT is trained specifically on Indian accented speech and mixed-language audio (e.g., Hindi + English words like *"Appointment book kar do"*).
> - In `languageResolver.ts`, script analysis detects Devanagari and regional linguistic markers (e.g. Marathi words like *मला, उद्या, पाहिजे* vs Hindi *मुझे, कल*).
> - `bulbul:v3` TTS synthesizes speech with native Indian phonemes (*Shubh* and *Shruti* voices), avoiding the robotic American accent typical of Western TTS models on Indian languages.

---

## 💬 8. Post-Call CRM & Automations

### Q17: What happens when a phone call ends?
> **Answer:**
> In [callSession.ts](file:///Users/sarthakkad/Desktop/projects/callGenie/apps/server/src/voice/callSession.ts#L190-L260):
> 1. Twilio stream closes $\rightarrow$ engine disconnects $\rightarrow$ call duration finalized in Supabase.
> 2. Async background LLM task runs on transcript:
>    - Extracts a 1–2 sentence **Call Summary**.
>    - Classifies **Customer Sentiment** (`positive`, `neutral`, `negative`).
>    - Detects if an appointment/room booking was confirmed.
> 3. If a booking was made, an automated personalized SMS confirmation is dispatched to the caller's phone via Twilio Messaging.

---

## 🔒 9. Security, Scalability & Production Hardening

### Q18: How do you secure Twilio webhooks and WebSocket streams?
> **Answer:**
> 1. **Twilio Signature Verification:** In `incomingCall.ts`, HTTP requests validate the `X-Twilio-Signature` header using HMAC-SHA1 against our `TWILIO_AUTH_TOKEN`.
> 2. **Short-Lived Signed Tokens:** Media stream WebSockets require a signed HMAC-SHA256 token (`?token=...`) with 300-second TTL, binding `businessId`, `callSid`, and `callerPhone` to prevent unauthorized WebSocket connections.
> 3. **Rate Limiting:** Fastify `rateLimiterHook` protects endpoints against denial-of-service.
> 4. **Resilient Fallbacks:** In-memory fallback business defaults prevent call drops if Supabase encounters a transient network hiccup.

---

## 💡 10. Behavioral & System Design Interview Questions

### Q19: What was the hardest bug or challenge you solved in this project?
> **Answer (STAR Method):**
> - **Situation:** When implementing tool calling in streaming voice, audio turns had noticeable latency stalls (>3 seconds), and interrupting the AI didn't stop audio immediately on the caller's phone.
> - **Task:** Build sub-second tool execution and instant barge-in without audio jitter.
> - **Action:**
>   1. Discovered Twilio's client buffer was playing queued audio; added native Twilio `{"event": "clear"}` control frame emission.
>   2. Built early-clause streaming in `SentenceChunker` to synthesize the first 6–8 words immediately while LLM streams the rest.
>   3. Migrated Sarvam LLM from `gpt-4o` to `gpt-4o-mini`, cutting first-token latency by ~380ms.
> - **Result:** Reduced turn latency to sub-700ms and achieved instant <20ms barge-in response.

### Q20: If you had 3 more months and a $100k budget, what would you build next?
> **Answer:**
> 1. **Local Indian SIP Trunking:** Replace Twilio with native Indian telco SIP trunks (Tata Tele / Airtel / Exotel) to drop telephony latency by 200ms and cut call costs by 80%.
> 2. **Fine-Tuned Small Speech Model (SLM):** Deploy a local self-hosted streaming LLM (e.g. Llama 3.2 3B / Mistral NeMo) on GPU edge nodes in Mumbai for zero cloud API hop latency.
> 3. **Proactive Outbound Campaigns:** Automated CRM-triggered appointment reminder dials with voicemail detection (AMD - Answering Machine Detection).

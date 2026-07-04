# CallGenie — Interview Q&A Preparation Guide

This document contains likely technical and architectural questions you may face in an interview regarding the CallGenie project, along with detailed, context-aware answers.

---

## 1. Architecture & General Decisions

**Q: Why did you choose a Monorepo architecture (Turborepo) for this project?**
**A:** A monorepo allowed me to keep the frontend (Next.js) and backend (Fastify) tightly coupled where it matters—specifically by using a `packages/shared` folder. This ensured that my TypeScript interfaces (like `CallTranscript` or `Customer`) and Zod schemas for API validation were shared universally. If I updated a database schema, TypeScript would immediately flag errors in both the server and dashboard, preventing runtime failures. Turborepo made caching and running tasks (`pnpm dev`) across multiple packages extremely fast.

**Q: Why Fastify instead of Express for the backend?**
**A:** Fastify has significantly lower overhead and faster routing than Express. Since the core of the application relies on handling rapid, high-throughput WebSocket events (bridging Twilio audio packets to OpenAI), minimizing event-loop blocking and HTTP overhead was critical. Fastify's native ecosystem (e.g., `@fastify/websocket`) is also heavily optimized for modern Node.js features.

**Q: You mention transitioning from LangChain to the OpenAI Realtime API. Why?**
**A:** In Phase 1, I built a text-only agent using LangChain to perfect the logic (RAG retrieval, tool execution, memory). However, for a *voice* agent, a traditional pipeline (Speech-To-Text -> LLM text generation -> Text-To-Speech) introduces massive latency (often 3-5 seconds), making conversations feel robotic and unnatural. OpenAI's Realtime API natively understands and generates audio stream-to-stream. By acting as a WebSocket bridge between Twilio and OpenAI, I reduced latency to sub-second levels and allowed for natural conversational features like "interruptions" (barge-in).

---

## 2. Telephony & Real-Time Streaming

**Q: Explain how the Twilio integration works.**
**A:** 
1. The user dials the Twilio phone number.
2. Twilio triggers an HTTP POST webhook (`/incoming-call`) to the Fastify server.
3. The server responds with TwiML (XML) using `<Connect><Stream url="wss://..."></Connect>`, instructing Twilio to open a WebSocket connection.
4. Once connected, Twilio streams raw audio packets (G.711 µ-law encoded as base64) to the server. 
5. The server establishes a secondary WebSocket to OpenAI and blindly forwards the payload, acting as a low-latency proxy. When OpenAI replies with audio, the server passes it back to Twilio.

**Q: How do you handle a user interrupting the AI (Barge-in)?**
**A:** The OpenAI Realtime API supports native Voice Activity Detection (VAD). When the user starts speaking while the AI is outputting audio, OpenAI automatically detects the interruption, halts its own generation, and emits an `input_audio_buffer.speech_started` event. In my `CallSession` class, I catch this event and immediately send a `clear` message back to Twilio so it stops playing the queued audio buffer to the user, creating a seamless interruption experience.

---

## 3. RAG (Retrieval-Augmented Generation) & Database

**Q: How does the Knowledge Base / RAG pipeline work?**
**A:** When a user uploads documents (PDFs, Markdown) via the dashboard, the server chunks the text using a custom overlapping text splitter (e.g., 500 characters, 50 overlap). It then generates vector embeddings using OpenAI's `text-embedding-3-small` model and stores them in Supabase using the `pgvector` extension. 
During a call, if the LLM needs information, it invokes a `searchKnowledgeBase` function. This executes a Postgres RPC function (`match_documents`) that computes the cosine similarity between the user's query vector and the database vectors, returning the top results contextually.

**Q: How did you design the database for Multi-Tenancy (SaaS)?**
**A:** I created a root `businesses` table. Every other table in the system (`documents`, `call_transcripts`, `customers`, `analytics_events`) contains a `business_id` foreign key. 
In the Fastify API, every request extracts a custom `X-Business-Id` header (passed securely from the NextAuth session on the frontend). All database queries enforce an `.eq('business_id', bId)` filter. 
For voice calls, the incoming webhook extracts the Twilio `To` number, looks up the corresponding `business_id` in the database, and injects it into the WebSocket URL stream, ensuring the agent uses the correct knowledge base and personality.

---

## 4. Function Calling & Integrations

**Q: How does the AI actually book an appointment?**
**A:** I pass a "tool registry" to the OpenAI Realtime API defining functions like `bookAppointment(date, time, service)`. The AI understands this schema. When the user says, "Book a haircut for tomorrow at 2 PM," the LLM suspends generation and returns a function call event.
The Node.js server catches this event, executes the actual TypeScript function (which calls the Google Calendar API via a Service Account), and then returns the success/failure state back to the LLM's WebSocket. The LLM then resumes and says, "You're all set for tomorrow at 2 PM!"

**Q: What happens if an external API (like Google Calendar) fails or is slow during a call?**
**A:** If an API call fails, the `try/catch` block in the tool registry catches it and returns a JSON error string to the LLM (e.g., `{"error": "Calendar API timeout"}`). Because the LLM is conversational, it can gracefully handle this by telling the user, "I'm having trouble accessing the calendar right now, can I take your number and have someone call you back?" 

---

## 5. Security & Deployment

**Q: How do you secure the application?**
**A:**
- **Authentication:** Next.js uses NextAuth v5 (Auth.js) with Google OAuth, ensuring we don't handle passwords directly.
- **Data Isolation:** Enforced at the application level via the `X-Business-Id` header checks and foreign key constraints in Supabase.
- **Webhook Security:** (If implemented) Validating Twilio webhook signatures to ensure `/incoming-call` is actually triggered by Twilio and not a malicious actor.
- **Secret Management:** Sensitive keys (Twilio Auth tokens, OpenAI keys, Supabase Service Role keys) are stored in `.env` and never exposed to the frontend.

**Q: What were the biggest challenges you faced in this project?**
**A:** Managing WebSocket state across three entities (User <-> Twilio <-> Fastify <-> OpenAI) was difficult. Ensuring that connections were closed properly if one side dropped to prevent memory leaks in the Node.js server required careful event listener management (`on('close')`, `on('error')`). Additionally, making sure the Fastify server accurately committed the final transcript to the database *after* the call ended required careful asynchronous state flushing.

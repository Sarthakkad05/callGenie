# CallGenie — In-Depth Architecture & Technical Overview

CallGenie is an advanced, multi-tenant SaaS platform that empowers businesses to deploy customized AI voice receptionists. This document explores the architectural decisions, data flow, and underlying mechanics of the entire system.

## 1. High-Level Architecture
CallGenie uses a **Monorepo** architecture (managed via Turborepo and pnpm workspaces) split into three primary packages:
1. `apps/server`: The Node.js Fastify backend handling voice websockets, integrations, and APIs.
2. `apps/dashboard`: A Next.js 14 frontend serving as the SaaS control panel.
3. `packages/shared`: Shared TypeScript types, Zod schemas, and common constants to enforce strong cross-boundary contracts.

### Technologies Used
- **Backend:** Node.js, Fastify, WebSocket (`ws`)
- **Frontend:** Next.js 14 (App Router), React Query, Tailwind CSS, NextAuth v5
- **Database:** Supabase (PostgreSQL), `pgvector` for semantic search
- **AI Core:** OpenAI Realtime API (`gpt-4o-realtime-preview`), text-embedding-3-small
- **Telephony:** Twilio (Webhooks + Media Streams)
- **Integrations:** Google Calendar API, Google Service Accounts

## 2. The Voice Pipeline (How a Call Happens)

The core technical challenge of CallGenie is achieving sub-second latency for natural conversations over standard telephony networks.

### Step 1: The Twilio Webhook
When a user dials a business's phone number, Twilio makes a `POST /incoming-call` request to our Fastify server.
- The server extracts the `To` phone number.
- It queries the database to find the `businessId` associated with that number.
- It returns **TwiML** (Twilio Markup Language) instructing Twilio to open a WebSocket connection (`<Stream>`) to our server at `/media-stream?businessId=xyz`.

### Step 2: WebSocket Bridge
Twilio connects to the Fastify WebSocket and begins sending raw audio chunks (G.711 PCMU / µ-law encoded at 8000Hz) encoded in base64 JSON packets.
- Instead of downloading the audio, transcribing it (STT), sending text to an LLM, and generating speech (TTS)—which causes massive latency—CallGenie acts as a **bridge**.
- It opens a secondary WebSocket connection directly to **OpenAI's Realtime API**.
- It forwards Twilio's raw audio packets directly into the OpenAI socket, and streams OpenAI's raw audio response packets directly back to Twilio.

### Step 3: Dynamic Context & Agent Configuration
Before connecting to OpenAI, the server uses the `businessId` to fetch the tenant's configuration:
- `agent_name` (e.g., "Aria")
- `agent_voice` (e.g., "alloy", "shimmer")
- `agent_instructions` (System prompt)
These parameters dynamically construct the OpenAI session, making the agent behave precisely how the business owner configured it.

## 3. Function Calling & Tool Execution

While the LLM handles audio processing internally, it can still interact with the real world through **Function Calling**. We inject a registry of tools into the OpenAI connection. 

When the model decides a user wants to book an appointment or check a policy, it emits a `response.function_call_arguments.done` event.

### The RAG Pipeline (Retrieval-Augmented Generation)
If the user asks a domain-specific question (e.g., "What is your refund policy?"), the LLM invokes the `searchKnowledgeBase` tool.
1. The tool takes the user's query and generates a vector embedding using `text-embedding-3-small`.
2. It executes a Postgres RPC call (`match_documents`) using `pgvector` to find the closest semantic chunks.
3. Crucially, the query is filtered by `business_id`, ensuring cross-tenant data isolation.
4. The retrieved text is returned to the LLM, which seamlessly synthesizes it into spoken audio.

### Google Calendar Integration
For booking, the LLM extracts the desired date/time and invokes `bookAppointment`.
- We use a **Google Service Account** with domain-wide delegation (or shared calendar access).
- The system queries the Google Calendar API for free/busy slots.
- If available, it creates the calendar event and returns success to the LLM.

## 4. Multi-Tenant SaaS Architecture (Row Level Isolation)

Transitioning from a single-tenant prototype to a multi-tenant SaaS requires strict data partitioning.
- **Shared Database, Isolated Rows:** Every table (`businesses`, `documents`, `customers`, `call_transcripts`) has a `business_id` foreign key.
- **Dashboard API:** The Next.js dashboard uses NextAuth to authenticate users. Upon login, a React Context provider fetches the user's `business_id` and globally attaches it to an Axios interceptor (`X-Business-Id`).
- **Backend Validation:** Every Fastify API endpoint extracts the header and forcefully scopes database queries via `.eq("business_id", bId)`. 

## 5. Analytics & Post-Call Processing

Because audio streams back and forth over WebSockets, generating analytics requires careful state management.
- The `CallSession` class maintains an array of `TranscriptTurn` objects, capturing both what the user said (converted to text by OpenAI) and what the agent said.
- When the WebSocket closes, the session commits the full JSON transcript to Supabase.
- An intent-logging system tracks the exact tools invoked (e.g., `appointment_booked`, `followup_sent`) allowing the dashboard to display precise conversion metrics and intent breakdowns over 7/30/90 day periods.

## Summary

CallGenie represents a modern approach to AI voice agents. By bypassing traditional TTS/STT pipelines in favor of OpenAI's multimodal Realtime API, and marrying it with robust Node.js streaming and a highly-scalable Next.js SaaS architecture, it delivers a deeply integrated, lightning-fast product ready for commercial deployment.

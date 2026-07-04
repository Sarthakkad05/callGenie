# Aria — AI Business Call Agent

An AI-powered business call agent built with **LangChain.js**, **Fastify**, and **Supabase**.
Phase 1 delivers a fully functional text-based CLI and REST API with RAG, conversation memory,
tool calling, and intent routing. No voice, no auth — production architecture, clean foundation.

---

## Architecture

```
┌──────────────────────────────────────────────────────────────────────┐
│                          Monorepo (Turborepo + pnpm)                 │
│                                                                      │
│  ┌─────────────────────────────────┐  ┌───────────────────────────┐  │
│  │     apps/server (Fastify)       │  │  apps/dashboard (Next.js) │  │
│  │                                 │  │  Phase 3 placeholder      │  │
│  │  ┌──────────────────────────┐   │  └───────────────────────────┘  │
│  │  │  AgentSession             │   │                                │
│  │  │  ┌─────────────────────┐ │   │  ┌───────────────────────────┐  │
│  │  │  │ Intent Router       │ │   │  │  packages/shared           │  │
│  │  │  │ (gpt-4o-mini, fast) │ │   │  │  - Types                  │  │
│  │  │  └──────┬──────────────┘ │   │  │  - Zod tool schemas       │  │
│  │  │         │ route by intent│   │  └───────────────────────────┘  │
│  │  │  ┌──────▼──────────────┐ │   │                                │
│  │  │  │ booking | faq |     │ │   │  ┌───────────────────────────┐  │
│  │  │  │ general chain       │ │   │  │  Supabase (pgvector)       │  │
│  │  │  └──────┬──────────────┘ │   │  │  - documents (RAG)        │  │
│  │  │         │ tool calls     │   │  │  - sessions               │  │
│  │  │  ┌──────▼──────────────┐ │   │  │  - call_logs              │  │
│  │  │  │ Tools               │ │   │  │  - appointments            │  │
│  │  │  │ bookAppointment     │ │   │  └───────────────────────────┘  │
│  │  │  │ lookupCustomer      │ │   │                                │
│  │  │  │ checkAvailability   │ │   │  ┌───────────────────────────┐  │
│  │  │  │ sendFollowUp        │ │   │  │  docs/ knowledge base     │  │
│  │  │  └─────────────────────┘ │   │  │  faq · services           │  │
│  │  └──────────────────────────┘   │  │  pricing · policies       │  │
│  └─────────────────────────────────┘  └───────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────┘
```

### Intent Routing

| User Intent   | Chain Used        | Tools Available                         |
|---------------|-------------------|-----------------------------------------|
| `booking`     | bookingChain      | checkAvailability, bookAppointment      |
| `availability`| bookingChain      | checkAvailability, bookAppointment      |
| `faq`         | ragChain          | Knowledge base (RAG retrieval)          |
| `unknown`     | ragChain → general| Knowledge base + all tools (fallback)   |
| `lookup`      | generalChain      | lookupCustomer, sendFollowUp            |
| `followup`    | generalChain      | lookupCustomer, sendFollowUp            |

---

## Prerequisites

- **Node.js** v20+ (`node --version`)
- **pnpm** v9+ (`npm install -g pnpm`)
- **Supabase** account — [supabase.com](https://supabase.com)
- **OpenAI** API key — [platform.openai.com](https://platform.openai.com)

---

## Setup

### 1. Clone the repository

```bash
git clone <your-repo-url> ai-call-agent
cd ai-call-agent
```

### 2. Install dependencies

```bash
pnpm install
```

### 3. Configure environment

```bash
cp .env.example .env
```

Edit `.env` and fill in all required values:

```env
OPENAI_API_KEY=sk-...
LLM_MODEL=gpt-4o

SUPABASE_URL=https://xxxx.supabase.co
SUPABASE_ANON_KEY=eyJ...
SUPABASE_SERVICE_ROLE_KEY=eyJ...

PORT=3000
NODE_ENV=development
```

### 4. Set up Supabase

1. Create a new project at [supabase.com](https://supabase.com)
2. Go to **SQL Editor** in your Supabase dashboard
3. Run the entire contents of `supabase/schema.sql`

This creates:
- `documents` table (RAG knowledge base with pgvector)
- `sessions` table (conversation state)
- `call_logs` table (full message history)
- `appointments` table (booking records)
- `match_documents` function (vector similarity search)

### 5. Seed the knowledge base

```bash
pnpm --filter server seed
```

Output:
```
📄 Found 4 document(s): faq.md, services.md, pricing.md, policies.md
   faq.md → 22 chunks
   services.md → 18 chunks
   pricing.md → 24 chunks
   policies.md → 20 chunks

⏳ Seeding 84 chunks from 4 files...
✅ Successfully seeded 84 chunks into Supabase.
```

Running a second time:
```
✅ Knowledge base already seeded (84 chunks found). Skipping.
```

### 6. Start the CLI (Phase 1 primary interface)

```bash
pnpm --filter server dev:cli
```

### 7. Start the API server (optional, for REST access)

```bash
pnpm --filter server dev:server
```

### 8. Start the dashboard (optional placeholder)

```bash
# Copy env file first
cp apps/dashboard/.env.local.example apps/dashboard/.env.local

pnpm --filter dashboard dev
# → http://localhost:3001
```

---

## CLI Commands

| Command              | Description                                        |
|----------------------|----------------------------------------------------|
| `!reset`             | Clear conversation history and reset session        |
| `!history`           | Print full message log from Supabase for this session |
| `!model`             | Display the currently active model                 |
| `!switch`            | Toggle between `gpt-4o` and `gpt-4o-mini`         |
| `!intent <message>`  | Classify intent without sending to the agent       |
| `!seed`              | Run the knowledge base seed script inline          |
| `!quit` / `!exit`    | Exit the CLI                                       |

---

## API Endpoints

### `GET /health`

```bash
curl localhost:3000/health
```

```json
{
  "status": "ok",
  "uptime": 42,
  "model": "gpt-4o",
  "nodeEnv": "development",
  "activeSessions": 1,
  "timestamp": "2024-03-15T10:00:00.000Z"
}
```

### `POST /chat`

```bash
curl -X POST localhost:3000/chat \
  -H "Content-Type: application/json" \
  -d '{"sessionId": "test-1", "message": "what services do you offer?"}'
```

```json
{
  "sessionId": "test-1",
  "response": "We offer six services: Initial Consultation (30 min), ...",
  "intent": "faq",
  "messageCount": 2
}
```

### `POST /session/:sessionId/switch-model`

```bash
curl -X POST localhost:3000/session/test-1/switch-model \
  -H "Content-Type: application/json" \
  -d '{"model": "gpt-4o-mini"}'
```

### `GET /session/:sessionId/logs`

```bash
curl localhost:3000/session/test-1/logs
```

### `DELETE /session/:sessionId`

```bash
curl -X DELETE localhost:3000/session/test-1
```

---

## Switching LLM Models

**At startup** — set `LLM_MODEL` in `.env`:
```env
LLM_MODEL=gpt-4o-mini
```

**At runtime via CLI:**
```
> !switch
  ✓ Model switched to gpt-4o-mini
```

**At runtime via API:**
```bash
curl -X POST localhost:3000/session/my-session/switch-model \
  -d '{"model": "gpt-4o-mini"}'
```

> **Note:** The intent router always uses `gpt-4o-mini` regardless of the active model
> to keep routing costs minimal.

---

## Project Structure

```
ai-call-agent/
├── apps/
│   ├── server/src/
│   │   ├── agent/         # AgentSession, memory, router, prompts
│   │   ├── chains/        # ragChain, bookingChain, generalChain
│   │   ├── tools/         # 4 mock StructuredTool implementations
│   │   ├── db/            # Supabase client, sessions, call logs
│   │   ├── config/        # Zod-validated env config
│   │   ├── scripts/       # seedDocs.ts
│   │   ├── server.ts      # Fastify API
│   │   └── cli.ts         # CLI test harness
│   └── dashboard/         # Next.js 14 placeholder (Phase 3)
├── packages/
│   └── shared/            # Shared types + Zod schemas
├── docs/                  # Knowledge base markdown files
├── supabase/
│   └── schema.sql         # Full DB schema + pgvector setup
└── README.md
```

---

## Phase Roadmap

| Phase | Status      | Description                                                  |
|-------|-------------|--------------------------------------------------------------|
| **1** | ✅ Complete | Text-only CLI + Fastify REST API + LangChain agent + RAG    |
| **2** | ✅ Complete | Voice pipeline — Twilio + Deepgram STT + OpenAI TTS          |
| **3** | 🔜 Planned  | Full Next.js dashboard — live transcripts, booking UI, analytics |
| **4** | 🔜 Planned  | Multi-tenant SaaS — auth, billing, per-business agent config |

---

## Phase 2 Setup — Voice Pipeline

> **Prerequisites**: Twilio account, Deepgram account, ngrok installed locally.

### New environment variables

Add these to your `.env` (see `.env.example` for the full list):

```env
TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
TWILIO_AUTH_TOKEN=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
TWILIO_PHONE_NUMBER=+14057837421
DEEPGRAM_API_KEY=your_deepgram_key_here
PUBLIC_BASE_URL=https://abc123.ngrok.io
```

### Step-by-step setup

1. **Start ngrok** to expose your local server:
   ```bash
   ngrok http 3000
   ```
   Copy the `https://` URL — e.g. `https://abc123.ngrok.io`

2. **Set `PUBLIC_BASE_URL`** in your `.env`:
   ```env
   PUBLIC_BASE_URL=https://abc123.ngrok.io
   ```

3. **Configure your Twilio phone number**:
   - Go to [Twilio Console](https://console.twilio.com) → Phone Numbers → Manage → Active Numbers
   - Click on `(405) 783-7421`
   - Under **Voice & Fax → A call comes in**:
     - Set webhook to: `https://abc123.ngrok.io/incoming-call`
     - Method: **HTTP POST**
   - Click **Save configuration**

4. **Start the server**:
   ```bash
   pnpm --filter server dev:server
   ```

5. **Call `(405) 783-7421`** from any phone.  
   You should hear: *"Please wait while we connect you to Aria."*  
   followed by Aria's voice responding to what you say.

### Expected terminal output

```
[WS] WebSocket handler registered
🚀 Aria server running on http://localhost:3000
   Model: gpt-4o
   Environment: development

[TWILIO] Incoming call: CAxxxx
[WS] New media stream connection
[WS] Stream connected
[CALL] New call session: CAxxxx
[CALL] Stream started: MZxxxx
[STT] transcript: "Hello"
[CALL] User said: "Hello"
[CALL] Aria responds: "Hello! How can I assist you today?"
[TTS] Converting 38 chars to audio...
```

### New API endpoints (Phase 2)

#### `POST /incoming-call`

Twilio webhook — returns TwiML instructing Twilio to stream audio to `/media-stream`.

```bash
curl -X POST localhost:3000/incoming-call \
  -d "CallSid=TEST123"
```

```xml
<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Say>Please wait while we connect you to Aria.</Say>
  <Connect>
    <Stream url="wss://abc123.ngrok.io/media-stream">
      <Parameter name="track" value="inbound_track" />
    </Stream>
  </Connect>
</Response>
```

#### `WS /media-stream`

Twilio Media Stream WebSocket — handles bidirectional mulaw audio.  
Not meant to be called directly; Twilio connects here automatically.

#### Updated `GET /health`

```json
{
  "status": "ok",
  "uptime": 42,
  "model": "gpt-4o",
  "nodeEnv": "development",
  "activeSessions": 0,
  "timestamp": "...",
  "voiceEnabled": true,
  "twilioNumber": "+14057837421",
  "activeCallSessions": 1
}
```

---

## Development

```bash
# Run all packages in dev mode (Turborepo)
pnpm dev

# Type-check all packages
pnpm typecheck

# Lint all packages
pnpm lint
```

---

## License

MIT

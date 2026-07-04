# CallGenie — Project Notes & Phase Tracker

> Running log of what was built each phase, decisions made, and architecture evolution.

---

## Phase 1 — Text-Only CLI Agent
**Status:** ✅ Complete

### What was built
- **Monorepo scaffold:** Turborepo + pnpm workspaces with `apps/server`, `apps/dashboard`, `packages/shared`.
- **Shared package:** Zod schemas and typed interfaces for robust cross-boundary typing.
- **Fastify Backend:** Basic REST server with LangChain logic.
- **Intent Router:** Lightweight `gpt-4o-mini` classifier to intelligently route incoming messages to specialized chains (RAG vs Booking vs General).
- **RAG Pipeline:** Vector embeddings using `text-embedding-3-small` in Supabase with `pgvector` for handling knowledge base queries.
- **CLI Harness:** Local terminal-based interface to simulate chatting with the agent.

### Key Decisions
- Mocking external APIs initially to perfect the internal LLM reasoning and intent switching logic before adding network overhead.
- Keeping the routing logic explicit and deterministic using a lightweight model to save cost and latency.

---

## Phase 2 — Real-Time Voice AI (Telephony Integration)
**Status:** ✅ Complete

### What was built
- **OpenAI Realtime API Integration:** Swapped LangChain text loops for a persistent WebSocket connection to OpenAI's Realtime API (`gpt-4o-realtime-preview`), enabling natural, low-latency spoken conversations.
- **Twilio Telephony:** Configured Twilio webhooks to answer phone calls and establish a bidirectional bi-directional media stream (`wss://`) bridging Twilio's raw ulaw audio with OpenAI.
- **Real APIs:** Replaced mock tools with live Google Calendar API integration for booking appointments and checking availability.
- **Call Session Management:** Designed a robust `CallSession` class to govern connection lifecycles, handle interrupted speech, and sync state to the database.

### Key Decisions
- Streaming raw audio bytes back and forth (no TTS/STT intermediary lag).
- Storing full conversation transcripts and semantic intent logs in Supabase post-call for analysis.

---

## Phase 3 — Web Dashboard & Analytics
**Status:** ✅ Complete

### What was built
- **Next.js 14 Frontend:** A beautiful, dark-mode dashboard (React, Tailwind CSS, Lucide Icons).
- **Live Call Monitoring:** Real-time visibility into active phone sessions.
- **Analytics Engine:** SQL queries in Fastify to calculate resolved call rates, booking conversion rates, and intent breakdowns over custom date ranges.
- **Configuration Hub:** UI to dynamically upload PDFs/Markdown files to reseed the RAG knowledge base.

### Key Decisions
- Using React Query for aggressive UI caching and polling.
- Exposing the `/health` endpoint to monitor active WebSocket connections to ensure the UI reflects active system load.

---

## Phase 4 — Multi-tenant SaaS Platform
**Status:** ✅ Complete

### What was built
- **Tenant Isolation:** Introduced a `businesses` table. Every transcript, customer, appointment, and document is now strictly scoped via a `business_id` foreign key.
- **NextAuth Integration:** Implemented Google OAuth via NextAuth v5 to manage user accounts.
- **Dynamic Context Injection:** The voice pipeline no longer relies on hardcoded environment variables. Incoming calls query the database via the Twilio `To` number to load the correct `businessId`, agent name, custom instructions, and voice type before initializing the OpenAI Realtime websocket.
- **Self-Serve Onboarding:** 4-step wizard for new users to connect Twilio credentials, define AI personalities, and upload custom PDFs.

### Key Decisions
- Moved API logic to enforce `X-Business-Id` header validation.
- Kept the platform strictly isolated so businesses cannot accidentally search other businesses' knowledge bases or book on the wrong calendar.

---

## 🚀 Step-by-Step Guide to Start and Test CallGenie

This section provides a complete walkthrough on how to start the platform, configure your first tenant (business), and test a live voice call.

### Step 1: Set up Environment Variables
Before running the project, make sure your `.env` file at the root of the project is fully populated. You will need:
- `OPENAI_API_KEY`
- `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`
- `AUTH_SECRET` (generate using `npx auth secret`)
- `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` (from Google Cloud Console for NextAuth login)

### Step 2: Install Dependencies & Start Servers
Open a terminal at the root of the project and run:
```bash
pnpm install
pnpm dev
```
This installs everything in the monorepo and spins up both:
- **Backend Server** on `http://localhost:3000`
- **Next.js Dashboard** on `http://localhost:3001`

### Step 3: Expose the Server via ngrok
Twilio needs a public URL to send webhooks to your local machine. Open a **second terminal** and run:
```bash
ngrok http 3000
```
Copy the generated `https://xxxx.ngrok-free.app` URL. 
Open your `.env` file and update `PUBLIC_BASE_URL` with this new URL. The backend server will hot-reload automatically.

### Step 4: Configure Twilio
1. Log into your Twilio Console.
2. Navigate to your Phone Numbers configuration.
3. Under **Voice & Fax**, find the "A call comes in" webhook setting.
4. Set it to `HTTP POST` and paste your ngrok URL with the `/incoming-call` endpoint:
   `https://xxxx.ngrok-free.app/incoming-call`
5. Save the configuration.

### Step 5: SaaS Onboarding (Dashboard)
1. Open your browser and go to `http://localhost:3001`.
2. Click **"Continue with Google"** to log in.
3. Since this is your first time, you will be redirected to the **Onboarding Wizard**:
   - **Step 1:** Enter your Business Name and Type.
   - **Step 2:** Provide your Twilio Account SID, Auth Token, and the exact Twilio Phone Number you configured in Step 4. Click "Validate Credentials".
   - **Step 3:** Choose your AI Agent's name (e.g., Aria), select a voice, and provide custom system instructions.
   - **Step 4:** Drag and drop Markdown (`.md`), Text (`.txt`), or PDF (`.pdf`) files containing your business knowledge (e.g., FAQs, pricing, policies) to automatically embed them into the RAG pipeline.

### Step 6: Test a Live Call

**Option A: Call Inbound**
1. Pick up your real cell phone.
2. Dial the Twilio Phone Number you just configured.

**Option B: Trigger Outbound Call via Terminal**
If you prefer to trigger the call programmatically, run this `curl` command to have Twilio call *you*:
```bash
curl -s -X POST "https://api.twilio.com/2010-04-01/Accounts/<TWILIO_ACCOUNT_SID>/Calls.json" \
  --user "<TWILIO_ACCOUNT_SID>:<TWILIO_AUTH_TOKEN>" \
  --data-urlencode "To=<YOUR_CELL_PHONE_NUMBER>" \
  --data-urlencode "From=<YOUR_TWILIO_NUMBER>" \
  --data-urlencode "Url=https://YOUR_NGROK_URL/incoming-call"
```

Once the call connects:
1. You should immediately hear your AI Agent answer using the custom greeting and voice you selected.
2. Ask a question based on the documents you uploaded in Step 5. The AI will query the knowledge base and answer dynamically!
3. Interrupt the AI by speaking over it to test the low-latency barge-in capability.

### Step 7: Review Analytics
After you hang up, return to the Dashboard at `http://localhost:3001`:
1. **Live Calls:** You should have seen the call appear here while it was active.
2. **Call History:** View the complete transcript of your test call, including tool execution logs and the AI's determined intent.
3. **Dashboard Summary:** See your total calls, resolved rate, and intent breakdown updated in real-time based on your test run.
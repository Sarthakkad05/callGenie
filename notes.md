# CallGenie — Project Notes & Phase Tracker

> Running log of what was built each phase, decisions made, and what's coming next.

---

## Phase 1 — Text-Only CLI Agent
**Date:** 2026-05-09
**Status:** ✅ Complete

### What was built
- **Monorepo scaffold** — Turborepo + pnpm workspaces with `apps/server`, `apps/dashboard`, `packages/shared`
- **Shared package** (`@ai-call-agent/shared`) — typed interfaces (`Message`, `SessionState`, `CallLog`, `IntentType`, etc.) + Zod schemas for all 4 tools
- **Fastify 4 server** — 5 REST endpoints: `GET /health`, `POST /chat`, `POST /session/:id/switch-model`, `DELETE /session/:id`, `GET /session/:id/logs`
- **LangChain agent** (`AgentSession` class) — initializes LLM, memory, vector store, and all chains on construction
- **Intent router** — lightweight `gpt-4o-mini` classifier that routes each message before the main chain runs
- **3 chains:**
  - `ragChain` — `RetrievalQAChain` with top-4 Supabase vector retrieval (used for `faq` / `unknown`)
  - `bookingChain` — `openai-functions` executor with `checkAvailability` + `bookAppointment` (used for `booking` / `availability`)
  - `generalChain` — `openai-functions` executor with all 4 tools (used for `lookup` / `followup`)
- **4 mock tools** — `bookAppointment`, `lookupCustomer`, `checkAvailability`, `sendFollowUp` (all mock, no real APIs)
- **Supabase integration** — `pgvector` for RAG, `sessions` + `call_logs` + `appointments` tables
- **Knowledge base** — 4 markdown docs (`faq.md`, `services.md`, `pricing.md`, `policies.md`) seeded via `RecursiveCharacterTextSplitter` + `text-embedding-3-small`
- **Seed script** — `pnpm --filter server seed` — idempotent, skips if already seeded
- **CLI harness** (`dev:cli`) — ANSI-colored readline loop with `!reset`, `!history`, `!model`, `!switch`, `!intent`, `!seed`, `!quit`
- **Next.js 14 dashboard** — placeholder page with live `/health` status card (Phase 3 placeholder)

### Key decisions
- `BufferMemory` used instead of `ConversationSummaryBufferMemory` — more stable across LangChain minor versions; trivial to swap in Phase 2
- `@langchain/core` added as an explicit direct dep (not just a transitive peer) to allow TypeScript to resolve its subpath exports
- `rootDirs` used in `tsconfig.json` instead of `rootDir` to allow cross-workspace path aliases without `rootDir` boundary errors
- `gpt-4o-mini` always used for intent routing regardless of active model — keeps routing cheap and fast
- All tools are **mock only** — no real booking/SMS/CRM APIs yet

### Tech versions (pinned)
| Package | Version |
|---------|---------|
| Node.js | 20+ |
| pnpm | 9.4.0 |
| Turborepo | 2.x |
| Fastify | 4.28.x |
| Next.js | 14.2.x |
| langchain | 0.3.x |
| @langchain/openai | 0.3.x |
| @langchain/core | 0.3.x |
| @langchain/community | 0.3.x |
| @supabase/supabase-js | 2.x |
| TypeScript | 5.x (strict) |
| OpenAI model | gpt-4o (switchable to gpt-4o-mini) |
| Embedding model | text-embedding-3-small |

---

<!-- Add future phases below as you go -->

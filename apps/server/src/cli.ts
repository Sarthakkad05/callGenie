import "dotenv/config";
import * as readline from "readline";
import { randomUUID } from "crypto";
import { AgentSession } from "./agent/index.js";
import { getLogs } from "./db/callLogs.js";
import { detectIntent } from "./agent/router.js";
import { config } from "./config/index.js";
import { supabase } from "./db/supabase.js";

// ============================================================
// ANSI color helpers (no extra packages)
// ============================================================
const C = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  cyan: "\x1b[36m",
  white: "\x1b[37m",
  magenta: "\x1b[35m",
  blue: "\x1b[34m",
};

function c(color: keyof typeof C, text: string): string {
  return `${C[color]}${text}${C.reset}`;
}

// ============================================================
// Banner
// ============================================================
function printBanner(model: string, supabaseOk: boolean): void {
  console.log("\n" + c("cyan", "╔══════════════════════════════════════════╗"));
  console.log(c("cyan", "║") + c("bold", "      Aria — AI Business Assistant        ") + c("cyan", "║"));
  console.log(c("cyan", "║") + c("dim", "      Phase 1 · Text-Only CLI Harness     ") + c("cyan", "║"));
  console.log(c("cyan", "╚══════════════════════════════════════════╝"));
  console.log(
    `\n  Model:    ${c("green", model)}`
  );
  console.log(
    `  Supabase: ${supabaseOk ? c("green", "● Connected") : c("red", "● Disconnected")}`
  );
  console.log(c("dim", "\n  Commands: !reset · !history · !model · !switch · !intent <msg> · !seed · !quit"));
  console.log(c("dim", "  ─────────────────────────────────────────────\n"));
}

// ============================================================
// Main CLI loop
// ============================================================
async function main(): Promise<void> {
  // Check Supabase connection
  let supabaseOk = false;
  try {
    const { error } = await supabase.from("sessions").select("id").limit(1);
    supabaseOk = !error;
  } catch {
    supabaseOk = false;
  }

  printBanner(config.LLM_MODEL, supabaseOk);

  const sessionId = randomUUID();
  const session = new AgentSession(sessionId);

  console.log(c("dim", "  Initializing agent (this may take a moment)..."));
  await session.init();
  console.log(c("green", "  ✓ Agent ready\n"));

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: c("dim", "  > "),
  });

  rl.prompt();

  rl.on("line", async (line) => {
    const input = line.trim();
    if (!input) {
      rl.prompt();
      return;
    }

    // ── Special commands ──────────────────────────────────────

    if (input === "!quit" || input === "!exit") {
      console.log(c("cyan", "\n  Goodbye! 👋\n"));
      rl.close();
      process.exit(0);
    }

    if (input === "!reset") {
      await session.reset();
      console.log(c("yellow", "  ✓ Session reset. Conversation history cleared.\n"));
      rl.prompt();
      return;
    }

    if (input === "!model") {
      console.log(
        `  Current model: ${c("green", session.getModel())}\n`
      );
      rl.prompt();
      return;
    }

    if (input === "!switch") {
      const current = session.getModel();
      const next =
        current === "gpt-4o" ? "gpt-4o-mini" : "gpt-4o";
      console.log(c("dim", `  Switching model to ${next}...`));
      await session.switchModel(next as "gpt-4o" | "gpt-4o-mini");
      console.log(
        `  ${c("green", "✓")} Model switched to ${c("green", next)}\n`
      );
      rl.prompt();
      return;
    }

    if (input === "!history") {
      console.log(c("dim", `\n  ── Session logs (${sessionId.slice(0, 8)}…) ──`));
      const logs = await getLogs(sessionId);
      if (logs.length === 0) {
        console.log(c("dim", "  No messages logged yet.\n"));
      } else {
        for (const log of logs) {
          const roleColor =
            log.role === "user" ? "dim" : log.role === "tool" ? "cyan" : "white";
          const prefix =
            log.role === "user" ? "  You  " : log.role === "tool" ? "  Tool " : "  Aria ";
          console.log(
            `${c(roleColor, prefix)}${c("dim", "│")} ${log.content.slice(0, 120)}${log.content.length > 120 ? "…" : ""}`
          );
        }
        console.log();
      }
      rl.prompt();
      return;
    }

    if (input.startsWith("!intent ")) {
      const msg = input.slice(8).trim();
      if (!msg) {
        console.log(c("red", "  Usage: !intent <your message>\n"));
        rl.prompt();
        return;
      }
      console.log(c("dim", "  Detecting intent..."));
      const intent = await detectIntent(msg);
      console.log(
        `  Intent: ${c("yellow", intent)}\n`
      );
      rl.prompt();
      return;
    }

    if (input === "!seed") {
      console.log(c("dim", "  Running seed script..."));
      try {
        const { execSync } = await import("child_process");
        execSync("pnpm seed", {
          stdio: "inherit",
          cwd: process.cwd(),
        });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        console.log(c("red", `  Seed failed: ${msg}\n`));
      }
      rl.prompt();
      return;
    }

    // ── Normal chat ───────────────────────────────────────────
    try {
      console.log(c("dim", "  Thinking..."));
      const { response, intent } = await session.chat(input);

      console.log(`\n  ${c("yellow", `[${intent}]`)}`);
      console.log(`  ${c("bold", "Aria:")} ${c("white", response)}\n`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.log(`\n  ${c("red", "Error:")} ${msg}\n`);
    }

    rl.prompt();
  });

  rl.on("close", () => {
    process.exit(0);
  });
}

main().catch((err) => {
  console.error(c("red", "\n❌ Fatal error:"), err instanceof Error ? err.message : err);
  process.exit(1);
});

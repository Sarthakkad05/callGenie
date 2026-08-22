import * as readline from "readline";
import { randomUUID } from "crypto";
import { RealtimeClient } from "./realtimeClient.js";
import { supabase } from "../db/supabase.js";

// ============================================================
// CLISession — text-mode Realtime session for the CLI harness
// ============================================================

// ANSI color helpers
const C = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  cyan: "\x1b[36m",
  white: "\x1b[37m",
};

function c(color: keyof typeof C, text: string): string {
  return `${C[color]}${text}${C.reset}`;
}

export class CLISession {
  private client: RealtimeClient;
  private sessionId: string;

  constructor() {
    this.sessionId = randomUUID();

    this.client = new RealtimeClient({
      sessionId: this.sessionId,
      // CLI mode has no business context — tools won't be called in text mode
      businessId: "cli",
      // Empty session config: CLI uses default model settings, no audio format needed
      sessionConfig: {},

      // No audio output in CLI mode — text transcripts only
      onAudioDelta: () => {},

      // Print transcripts to the terminal with colors
      onTranscript: (text, role) => {
        if (role === "user") {
          console.log(`\n  ${c("dim", "You:")} ${c("white", text)}`);
        } else {
          console.log(`\n  ${c("bold", "Aria:")} ${c("cyan", text)}\n`);
        }
      },

      onError: (err) => {
        console.error(`\n  ${c("red", "Realtime error:")} ${err.message}\n`);
      },
    });
  }

  async start(): Promise<void> {
    console.log("\n" + c("cyan", "╔══════════════════════════════════════════════╗"));
    console.log(c("cyan", "║") + c("bold", "     Aria — AI Business Assistant           ") + c("cyan", "║"));
    console.log(c("cyan", "║") + c("dim",  "     CLI / Realtime API mode                 ") + c("cyan", "║"));
    console.log(c("cyan", "╚══════════════════════════════════════════════╝"));

    console.log(c("dim", "\n  Connecting to GPT-4o Realtime API..."));
    await this.client.connect();
    console.log(c("green", "  ✓ Connected\n"));

    console.log(c("dim", `  Session ID: ${this.sessionId.slice(0, 8)}…`));
    console.log(c("dim", "  Commands: !quit · !history · !reset\n"));
    console.log(c("dim", "  ─────────────────────────────────────────────\n"));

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

      // ── Special commands ──────────────────────────────────

      if (input === "!quit" || input === "!exit") {
        this.client.disconnect();
        console.log(c("cyan", "\n  Goodbye! 👋\n"));
        rl.close();
        process.exit(0);
      }

      if (input === "!reset") {
        this.client.disconnect();
        console.log(c("dim", "\n  Reconnecting..."));
        await this.client.connect();
        console.log(c("yellow", "  ✓ Session reset.\n"));
        rl.prompt();
        return;
      }

      if (input === "!history") {
        console.log(c("dim", `\n  ── Transcript (${this.sessionId.slice(0, 8)}…) ──`));
        const { data } = await supabase
          .from("call_transcripts")
          .select("turns")
          .eq("session_id", this.sessionId)
          .maybeSingle();

        if (!data || !Array.isArray(data.turns) || data.turns.length === 0) {
          console.log(c("dim", "  No transcript yet.\n"));
        } else {
          for (const turn of data.turns as Array<{ role: string; content: string }>) {
            const roleColor = turn.role === "user" ? "dim" : "white";
            const prefix = turn.role === "user" ? "  You  " : "  Aria ";
            console.log(
              `${c(roleColor, prefix)}${c("dim", "│")} ${turn.content.slice(0, 120)}${turn.content.length > 120 ? "…" : ""}`
            );
          }
          console.log();
        }
        rl.prompt();
        return;
      }

      // ── Normal text message ───────────────────────────────
      this.client.sendText(input);
      rl.prompt();
    });

    rl.on("close", () => {
      this.client.disconnect();
      process.exit(0);
    });
  }
}

import "dotenv/config";
import { CLISession } from "./realtime/cliSession.js";

// ============================================================
// cli.ts — Aria CLI using GPT-4o Realtime API (text mode)
// ============================================================

const session = new CLISession();
session.start().catch((err: unknown) => {
  const msg = err instanceof Error ? err.message : String(err);
  console.error(`\x1b[31m\n❌ Fatal error:\x1b[0m ${msg}`);
  process.exit(1);
});

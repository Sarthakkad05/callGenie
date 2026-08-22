import "dotenv/config";
import { z } from "zod";

// ============================================================
// Environment validation schema
// ============================================================
const EnvSchema = z.object({
  OPENAI_API_KEY: z
    .string()
    .min(1, "OPENAI_API_KEY is required. Set it in your .env file."),
  OPENAI_REALTIME_MODEL: z
    .string()
    .default("gpt-realtime-mini"),
  SUPABASE_URL: z
    .string()
    .url("SUPABASE_URL must be a valid URL. Set it in your .env file."),
  SUPABASE_ANON_KEY: z
    .string()
    .min(1, "SUPABASE_ANON_KEY is required. Set it in your .env file."),
  SUPABASE_SERVICE_ROLE_KEY: z
    .string()
    .min(
      1,
      "SUPABASE_SERVICE_ROLE_KEY is required. Set it in your .env file."
    ),
  PORT: z.coerce.number().default(3000),
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
  LLM_MODEL: z.string().optional().default("gpt-4o"), // legacy Phase 1 field — no longer used by Realtime pipeline

  // ── Voice & Telephony ─────────────────────────────────────
  TELEPHONY_PROVIDER: z.enum(["twilio", "indian"]).default("twilio"),
  VOICE_ENGINE: z.enum(["openai_realtime", "sarvam", "auto"]).default("auto"),
  SARVAM_API_KEY: z.string().optional(),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_PHONE_NUMBER: z.string().optional(),
  PUBLIC_BASE_URL: z
    .string()
    .optional()
    .transform((v) => (v === "" ? undefined : v))
    .pipe(z.string().url().optional()),

  // ── Google Calendar (Service Account) ─────────────────────
  GOOGLE_SERVICE_ACCOUNT_EMAIL: z.string().optional(),
  GOOGLE_PRIVATE_KEY: z.string().optional(),
  GOOGLE_CALENDAR_ID: z.string().optional(),
});

// ============================================================
// Parse & export typed config
// ============================================================
const parsed = EnvSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((i) => `  • ${i.path.join(".")}: ${i.message}`)
    .join("\n");
  console.error(`\n❌ Invalid environment configuration:\n${issues}\n`);
  console.error(
    "Tip: Copy .env.example to .env and fill in all required values.\n"
  );
  process.exit(1);
}

export const config = parsed.data;
export type Config = typeof config;

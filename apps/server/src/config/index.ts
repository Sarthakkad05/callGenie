import "dotenv/config";
import { z } from "zod";

// ============================================================
// Environment validation schema
// ============================================================
const EnvSchema = z.object({
  OPENAI_API_KEY: z
    .string()
    .min(1, "OPENAI_API_KEY is required. Set it in your .env file."),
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
  LLM_MODEL: z.enum(["gpt-4o", "gpt-4o-mini"]).default("gpt-4o"),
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

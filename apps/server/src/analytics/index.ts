import type { AnalyticsProvider } from "./types.js";
import { SupabaseAnalyticsProvider } from "./supabaseProvider.js";

// Global analytics provider instance
export const analytics: AnalyticsProvider = new SupabaseAnalyticsProvider();

import { supabase } from "../db/supabase.js";
import { createLogger } from "../logger.js";
import type { AnalyticsProvider, AnalyticsEvent } from "./types.js";

const log = createLogger("ANALYTICS");

export class SupabaseAnalyticsProvider implements AnalyticsProvider {
  async trackEvent(event: AnalyticsEvent): Promise<void> {
    const { error } = await supabase.from("analytics_events").insert({
      business_id: event.businessId,
      session_id: event.sessionId,
      event_type: event.eventType,
      intent: event.intent ?? null,
      tool_name: event.toolName ?? null,
      metadata: event.metadata ?? {},
    });

    if (error) {
      log.error("Failed to track analytics event", { 
        error: error.message, 
        eventType: event.eventType,
        businessId: event.businessId 
      });
    } else {
      log.debug("Analytics event tracked", { eventType: event.eventType });
    }
  }
}

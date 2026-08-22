export interface AnalyticsEvent {
  businessId?: string;
  sessionId?: string | null;
  eventType: string;
  intent?: string;
  toolName?: string;
  metadata?: Record<string, unknown>;
}

export interface AnalyticsProvider {
  /**
   * Track an analytics event (e.g. tool execution, intent classification, etc).
   */
  trackEvent(event: AnalyticsEvent): Promise<void>;
}

import type { MessagingProvider } from "./types.js";
import { TwilioMessagingProvider } from "./twilio/provider.js";

// Global messaging provider instance
// To switch providers in the future, just swap this implementation.
export const messagingProvider: MessagingProvider = new TwilioMessagingProvider();

import { BookAppointmentTool } from "./bookAppointment.js";
import { LookupCustomerTool } from "./lookupCustomer.js";
import { CheckAvailabilityTool } from "./checkAvailability.js";
import { SendFollowUpTool } from "./sendFollowUp.js";
import type { StructuredTool } from "@langchain/core/tools";

// ============================================================
// Tool registry — instantiate and export all tools
// ============================================================

export const bookAppointmentTool = new BookAppointmentTool();
export const lookupCustomerTool = new LookupCustomerTool();
export const checkAvailabilityTool = new CheckAvailabilityTool();
export const sendFollowUpTool = new SendFollowUpTool();

/** All tool instances — passed to agent executors */
export const toolDefinitions: StructuredTool[] = [
  bookAppointmentTool,
  lookupCustomerTool,
  checkAvailabilityTool,
  sendFollowUpTool,
];

import { bookAppointment, bookAppointmentDefinition } from "./bookAppointment.js";
import { lookupCustomer, lookupCustomerDefinition } from "./lookupCustomer.js";
import { checkAvailability, checkAvailabilityDefinition } from "./checkAvailability.js";
import { sendFollowUp, sendFollowUpDefinition } from "./sendFollowUp.js";
import { searchKnowledgeBase, searchKnowledgeBaseDefinition } from "./searchKnowledgeBase.js";

// ============================================================
// Tool registry — definitions for Realtime API session config
//              + handler map for tool call dispatch
// ============================================================

/** JSON Schema tool definitions passed to the Realtime API session config */
export const toolDefinitions = [
  bookAppointmentDefinition,
  lookupCustomerDefinition,
  checkAvailabilityDefinition,
  sendFollowUpDefinition,
  searchKnowledgeBaseDefinition,
];

/** Tool definitions formatted for OpenAI Chat Completions (with nested function object) */
export const chatCompletionTools = toolDefinitions.map((t) => ({
  type: "function" as const,
  function: {
    name: t.name,
    description: t.description,
    parameters: t.parameters,
  },
}));

/** Map of tool name → async handler function */
export const toolHandlers: Record<string, (args: Record<string, unknown>, businessId: string) => Promise<string>> = {
  bookAppointment: bookAppointment as unknown as (args: Record<string, unknown>, businessId: string) => Promise<string>,
  lookupCustomer: lookupCustomer as unknown as (args: Record<string, unknown>, businessId: string) => Promise<string>,
  checkAvailability: checkAvailability as unknown as (args: Record<string, unknown>, businessId: string) => Promise<string>,
  sendFollowUp: sendFollowUp as unknown as (args: Record<string, unknown>, businessId: string) => Promise<string>,
  search_knowledge_base: searchKnowledgeBase as unknown as (args: Record<string, unknown>, businessId: string) => Promise<string>,
};

import { getCustomerByIdentifier } from "../db/customers.js";
import { analytics } from "../analytics/index.js";
import { createLogger } from "../logger.js";

const log = createLogger("TOOL");

// ============================================================
// lookupCustomer — plain async tool (no LangChain base class)
// ============================================================

export interface LookupCustomerInput {
  identifier: string;
}

export const lookupCustomerDefinition = {
  type: "function" as const,
  name: "lookupCustomer",
  description:
    "Look up a customer record using their phone number or email address. " +
    "Returns customer name, contact info, service history, and account notes.",
  parameters: {
    type: "object",
    properties: {
      identifier: {
        type: "string",
        description: "Customer phone number or email address used to look them up",
      },
    },
    required: ["identifier"],
  },
};

export async function lookupCustomer(args: LookupCustomerInput, businessId: string): Promise<string> {
  const toolLog = log.child({ tool: "lookupCustomer", businessId });
  toolLog.info("Looking up customer", { identifier: args.identifier });

  void analytics.trackEvent({
    businessId,
    eventType: "tool_called",
    toolName: "lookupCustomer",
  });

  try {
    const data = await getCustomerByIdentifier(businessId, args.identifier);
    
    if (!data) {
      const result = {
        found: false,
        message: `No customer record found for: ${args.identifier}. They may not be registered.`,
      };
      toolLog.debug("Customer not found", { identifier: args.identifier });
      return JSON.stringify(result);
    }

    const result = { found: true, ...data };
    toolLog.info("Customer found", { customerName: data.name });
    return JSON.stringify(result);
  } catch (err) {
    toolLog.error("Unexpected error", { error: err instanceof Error ? err.message : String(err) });
    return JSON.stringify({ found: false, error: "Lookup failed" });
  }
}

import { supabase } from "../db/supabase.js";
import { logAnalyticsEvent } from "../db/transcripts.js";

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
  console.log(
    `\x1b[36m[TOOL] lookupCustomer | identifier: ${args.identifier}\x1b[0m`
  );

  void logAnalyticsEvent(null, "tool_called", undefined, "lookupCustomer");

  try {
    const { data, error } = await supabase
      .from("customers")
      .select("*")
      .eq("business_id", businessId)
      .or(`phone.eq.${args.identifier},email.eq.${args.identifier}`)
      .maybeSingle();

    if (error) {
      console.error(`[TOOL] lookupCustomer Supabase error:`, error.message);
      return JSON.stringify({ found: false, error: "Lookup failed" });
    }

    if (!data) {
      const result = {
        found: false,
        message: `No customer record found for: ${args.identifier}. They may not be registered.`,
      };
      console.log(`\x1b[36m[TOOL] lookupCustomer | NOT FOUND\x1b[0m`);
      return JSON.stringify(result);
    }

    const result = { found: true, ...data };
    console.log(`\x1b[36m[TOOL] lookupCustomer | FOUND: ${data.name}\x1b[0m`);
    return JSON.stringify(result);
  } catch (err) {
    console.error(`[TOOL] lookupCustomer unexpected error:`, err);
    return JSON.stringify({ found: false, error: "Lookup failed" });
  }
}

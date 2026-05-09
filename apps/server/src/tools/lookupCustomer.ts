import { StructuredTool } from "@langchain/core/tools";
import { LookupCustomerSchema, type LookupCustomerInput } from "@ai-call-agent/shared";

// ============================================================
// lookupCustomer tool
// ============================================================

const MOCK_CUSTOMERS = [
  {
    name: "Sarah Mitchell",
    email: "sarah.mitchell@email.com",
    phone: "+1 (555) 234-5678",
    lastVisit: "2024-02-14",
    preferredService: "Standard Appointment",
    membershipTier: "Gold",
    notes: "Prefers morning appointments. Allergic to latex products.",
  },
  {
    name: "David Chen",
    email: "dchen@workmail.com",
    phone: "+1 (555) 876-5432",
    lastVisit: "2024-01-28",
    preferredService: "Premium Package",
    membershipTier: "Platinum",
    notes: "Referred by colleague. Prefers Friday afternoons.",
  },
  {
    name: "Priya Nair",
    email: "priya.nair@personal.com",
    phone: "+1 (555) 123-9876",
    lastVisit: "2024-03-05",
    preferredService: "Wellness Review",
    membershipTier: "Silver",
    notes: "First-time member. Completed onboarding survey.",
  },
];

export class LookupCustomerTool extends StructuredTool {
  name = "lookupCustomer";
  description =
    "Look up a customer record using their phone number or email address. " +
    "Returns customer name, contact info, service history, and account notes. " +
    "Use '999' in the identifier to simulate a not-found scenario.";
  schema = LookupCustomerSchema;

  protected async _call(input: LookupCustomerInput): Promise<string> {
    // Simulate not-found for any identifier containing "999"
    if (input.identifier.includes("999")) {
      const result = {
        found: false,
        message: `No customer record found for identifier: ${input.identifier}. They may not be registered in our system.`,
      };
      console.log(
        `\x1b[36m[TOOL] lookupCustomer | input: ${JSON.stringify(input)} | result: NOT FOUND\x1b[0m`
      );
      return JSON.stringify(result);
    }

    // Pick a deterministic mock customer based on identifier hash
    const idx = input.identifier.length % MOCK_CUSTOMERS.length;
    const customer = MOCK_CUSTOMERS[idx];

    const result = { found: true, ...customer };

    console.log(
      `\x1b[36m[TOOL] lookupCustomer | input: ${JSON.stringify(input)} | result: ${customer?.name ?? "unknown"}\x1b[0m`
    );

    return JSON.stringify(result);
  }
}

import { StructuredTool } from "@langchain/core/tools";
import { CheckAvailabilitySchema, type CheckAvailabilityInput } from "@ai-call-agent/shared";

// ============================================================
// checkAvailability tool
// ============================================================

// Slots vary by service type to feel realistic
const SLOT_SETS: Record<string, string[]> = {
  "Initial Consultation": ["9:00 AM", "9:30 AM", "11:00 AM", "3:00 PM"],
  "Standard Appointment": ["10:00 AM", "11:30 AM", "2:00 PM", "3:30 PM", "4:00 PM"],
  "Premium Package": ["10:00 AM", "1:00 PM", "3:00 PM"],
  "Express Check-In": ["9:00 AM", "10:15 AM", "11:30 AM", "1:45 PM", "3:00 PM", "4:30 PM"],
  "Wellness Review": ["10:30 AM", "12:00 PM", "2:30 PM", "4:00 PM"],
  "Group Session": ["10:00 AM", "2:00 PM"],
};

const DEFAULT_SLOTS = ["10:00 AM", "11:30 AM", "2:00 PM", "3:30 PM", "4:00 PM"];

export class CheckAvailabilityTool extends StructuredTool {
  name = "checkAvailability";
  description =
    "Check available appointment time slots for a specific date and service type. " +
    "Returns a list of open time slots. Always call this before bookAppointment " +
    "to confirm a time slot is available.";
  schema = CheckAvailabilitySchema;

  protected async _call(input: CheckAvailabilityInput): Promise<string> {
    const slots = SLOT_SETS[input.service] ?? DEFAULT_SLOTS;

    const result = {
      date: input.date,
      service: input.service,
      availableSlots: slots,
      note: `${slots.length} slots available for ${input.service} on ${input.date}. Book early to secure your preferred time.`,
    };

    console.log(
      `\x1b[36m[TOOL] checkAvailability | input: ${JSON.stringify(input)} | slots: ${slots.join(", ")}\x1b[0m`
    );

    return JSON.stringify(result);
  }
}

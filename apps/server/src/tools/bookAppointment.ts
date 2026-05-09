import { StructuredTool } from "@langchain/core/tools";
import { BookAppointmentSchema, type BookAppointmentInput } from "@ai-call-agent/shared";
import { supabase } from "../db/supabase.js";

// ============================================================
// bookAppointment tool
// ============================================================

export class BookAppointmentTool extends StructuredTool {
  name = "bookAppointment";
  description =
    "Book a new appointment for a customer. Returns a confirmation number and success message. " +
    "Always verify availability first with checkAvailability before calling this tool.";
  schema = BookAppointmentSchema;

  protected async _call(input: BookAppointmentInput): Promise<string> {
    const confirmationNumber = `APT-${Math.floor(100000 + Math.random() * 900000)}`;

    const result = {
      confirmationNumber,
      customerName: input.customerName,
      service: input.service,
      date: input.date,
      time: input.time,
      message: `Appointment booked successfully for ${input.customerName} on ${input.date} at ${input.time} for ${input.service}.`,
    };

    console.log(
      `\x1b[36m[TOOL] bookAppointment | input: ${JSON.stringify(input)} | result: ${JSON.stringify(result)}\x1b[0m`
    );

    // Persist to Supabase appointments table
    const { error } = await supabase.from("appointments").insert({
      confirmation_number: confirmationNumber,
      customer_name: input.customerName,
      customer_phone: input.customerPhone ?? null,
      service: input.service,
      appointment_date: input.date,
      appointment_time: input.time,
      session_id: null, // session_id injected at agent layer if needed
    });

    if (error) {
      console.error(`[TOOL] bookAppointment DB error:`, error.message);
    }

    return JSON.stringify(result);
  }
}

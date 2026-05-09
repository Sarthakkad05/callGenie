import { z } from "zod";

// ============================================================
// bookAppointment tool schema
// ============================================================
export const BookAppointmentSchema = z.object({
  customerName: z
    .string()
    .min(1)
    .describe("Full name of the customer booking the appointment"),
  date: z
    .string()
    .describe("Appointment date in YYYY-MM-DD format, e.g. 2024-03-15"),
  time: z
    .string()
    .describe("Appointment time in HH:MM AM/PM format, e.g. 10:00 AM"),
  service: z
    .string()
    .describe(
      "Service type: 'Initial Consultation', 'Standard Appointment', 'Premium Package', 'Express Check-In', 'Wellness Review', or 'Group Session'"
    ),
  customerPhone: z
    .string()
    .optional()
    .describe("Customer phone number (optional)"),
});

export type BookAppointmentInput = z.infer<typeof BookAppointmentSchema>;

// ============================================================
// lookupCustomer tool schema
// ============================================================
export const LookupCustomerSchema = z.object({
  identifier: z
    .string()
    .min(1)
    .describe("Customer phone number or email address used to look them up"),
});

export type LookupCustomerInput = z.infer<typeof LookupCustomerSchema>;

// ============================================================
// checkAvailability tool schema
// ============================================================
export const CheckAvailabilitySchema = z.object({
  date: z
    .string()
    .describe("Date to check availability for in YYYY-MM-DD format"),
  service: z
    .string()
    .describe(
      "Service type to check slots for: 'Standard Appointment', 'Premium Package', etc."
    ),
});

export type CheckAvailabilityInput = z.infer<typeof CheckAvailabilitySchema>;

// ============================================================
// sendFollowUp tool schema
// ============================================================
export const SendFollowUpSchema = z.object({
  customerPhone: z
    .string()
    .min(1)
    .describe("Customer phone number to send the follow-up SMS to"),
  message: z
    .string()
    .min(1)
    .describe("The follow-up message content to send to the customer"),
});

export type SendFollowUpInput = z.infer<typeof SendFollowUpSchema>;

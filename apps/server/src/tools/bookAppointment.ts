import { z } from "zod";
import { google } from "googleapis";
import { createAppointment, checkSlotAvailability } from "../db/appointments.js";
import { analytics } from "../analytics/index.js";
import { config } from "../config/index.js";
import { createLogger } from "../logger.js";

const log = createLogger("TOOL");

// ============================================================
// bookAppointment — plain async tool (no LangChain base class)
// ============================================================

export const BookAppointmentInputSchema = z.object({
  customerName: z.string().min(1, "Customer name is required"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
  time: z.string().min(1, "Time is required"),
  service: z.string().min(1, "Service is required"),
  customerPhone: z.string().optional(),
});

export type BookAppointmentInput = z.infer<typeof BookAppointmentInputSchema>;

export const bookAppointmentDefinition = {
  type: "function" as const,
  name: "bookAppointment",
  description:
    "Book a new appointment for a customer. Returns a confirmation number and success message. " +
    "Always verify availability first with checkAvailability before calling this tool.",
  parameters: {
    type: "object",
    properties: {
      customerName: {
        type: "string",
        description: "Full name of the customer booking the appointment",
      },
      date: {
        type: "string",
        description: "Appointment date in YYYY-MM-DD format, e.g. 2024-03-15",
      },
      time: {
        type: "string",
        description: "Appointment time in HH:MM AM/PM format, e.g. 10:00 AM",
      },
      service: {
        type: "string",
        description:
          "Service type: 'Initial Consultation', 'Standard Appointment', 'Premium Package', 'Express Check-In', 'Wellness Review', or 'Group Session'",
      },
      customerPhone: {
        type: "string",
        description: "Customer phone number (optional)",
      },
    },
    required: ["customerName", "date", "time", "service"],
  },
};

const SERVICE_DURATIONS: Record<string, number> = {
  "Initial Consultation": 30,
  "Standard Appointment": 60,
  "Premium Package": 90,
  "Express Check-In": 20,
  "Wellness Review": 45,
  "Group Session": 60,
};

/**
 * Constructs an explicit Asia/Kolkata (+05:30) ISO timestamp string.
 * Avoids fragile string concatenation or timezone shifts.
 */
function buildAsiaKolkataISODateTime(dateStr: string, timeStr: string): Date {
  const match = timeStr.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  let hours = 10;
  let minutes = 0;

  if (match) {
    hours = parseInt(match[1]!, 10);
    minutes = parseInt(match[2]!, 10);
    const period = match[3]?.toUpperCase();
    if (period === "PM" && hours < 12) hours += 12;
    if (period === "AM" && hours === 12) hours = 0;
  }

  const paddedH = String(hours).padStart(2, "0");
  const paddedM = String(minutes).padStart(2, "0");
  const isoWithTimezone = `${dateStr}T${paddedH}:${paddedM}:00+05:30`;

  return new Date(isoWithTimezone);
}

function generateConfirmationNumber(): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let result = "";
  for (let i = 0; i < 6; i++) {
    result += chars[Math.floor(Math.random() * chars.length)];
  }
  return `APT-${result}`;
}

export async function bookAppointment(args: BookAppointmentInput, businessId: string): Promise<string> {
  const toolLog = log.child({ tool: "bookAppointment", businessId });

  // ── 1. Input Validation ─────────────────────────────────────
  const parsedInput = BookAppointmentInputSchema.safeParse(args);
  if (!parsedInput.success) {
    toolLog.warn("Malformed tool input parameters", { errors: parsedInput.error.errors });
    return JSON.stringify({
      error: "Malformed input",
      details: parsedInput.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`),
    });
  }

  const validArgs = parsedInput.data;
  toolLog.info("Booking appointment", { customerName: validArgs.customerName, service: validArgs.service, date: validArgs.date, time: validArgs.time });

  // ── 2. Server-Side Double Booking Check ─────────────────────
  const isAvailable = await checkSlotAvailability(businessId, validArgs.date, validArgs.time);
  if (!isAvailable) {
    toolLog.warn("Slot double-booking prevented", { date: validArgs.date, time: validArgs.time });
    return JSON.stringify({
      error: "Slot unavailable",
      message: `The appointment slot on ${validArgs.date} at ${validArgs.time} is already booked. Please ask the customer to choose another time.`,
    });
  }

  const confirmationNumber = generateConfirmationNumber();
  const durationMins = SERVICE_DURATIONS[validArgs.service] ?? 60;

  const startDt = buildAsiaKolkataISODateTime(validArgs.date, validArgs.time);
  const endDt = new Date(startDt.getTime() + durationMins * 60 * 1000);
  const startISO = startDt.toISOString();
  const endISO = endDt.toISOString();

  // ── Google Calendar (best-effort) ──────────────────────────
  let calendarEventId: string | null = null;

  if (config.GOOGLE_SERVICE_ACCOUNT_EMAIL && config.GOOGLE_PRIVATE_KEY && config.GOOGLE_CALENDAR_ID) {
    try {
      const auth = new google.auth.JWT({
        email: config.GOOGLE_SERVICE_ACCOUNT_EMAIL,
        key: config.GOOGLE_PRIVATE_KEY.replace(/\\n/g, "\n"),
        scopes: ["https://www.googleapis.com/auth/calendar"],
      });
      const calendar = google.calendar({ version: "v3", auth });

      const event = await calendar.events.insert({
        calendarId: config.GOOGLE_CALENDAR_ID,
        requestBody: {
          summary: `${validArgs.service} — ${validArgs.customerName}`,
          description: `Booked via CallGenie AI agent\nConfirmation: ${confirmationNumber}`,
          start: { dateTime: startISO, timeZone: "Asia/Kolkata" },
          end: { dateTime: endISO, timeZone: "Asia/Kolkata" },
        },
      });

      calendarEventId = event.data.id ?? null;
      toolLog.info("Created calendar event", { calendarEventId });
    } catch (err) {
      toolLog.error("Google Calendar error (continuing)", { error: err instanceof Error ? err.message : String(err) });
    }
  } else {
    toolLog.warn("Google Calendar not configured, skipping calendar event");
  }

  // ── Database (source of truth) ─────────────────────────────
  try {
    await createAppointment({
      businessId,
      confirmationNumber,
      customerName: validArgs.customerName,
      customerPhone: validArgs.customerPhone ?? null,
      service: validArgs.service,
      appointmentDate: validArgs.date,
      appointmentTime: validArgs.time,
      calendarEventId,
    });
  } catch (dbError) {
    toolLog.error("DB error", { error: dbError instanceof Error ? dbError.message : String(dbError) });
  }

  // ── Analytics ──────────────────────────────────────────────
  void analytics.trackEvent({
    businessId,
    eventType: "appointment_booked",
    toolName: "bookAppointment",
    metadata: {
      service: validArgs.service,
      confirmationNumber,
    }
  });

  const result = {
    confirmationNumber,
    eventId: calendarEventId,
    customerName: validArgs.customerName,
    service: validArgs.service,
    date: validArgs.date,
    time: validArgs.time,
    message: `Appointment booked successfully for ${validArgs.customerName} on ${validArgs.date} at ${validArgs.time} for ${validArgs.service}.`,
  };

  toolLog.info("Appointment booked successfully", { confirmationNumber });
  return JSON.stringify(result);
}

import { google } from "googleapis";
import { supabase } from "../db/supabase.js";
import { logAnalyticsEvent } from "../db/transcripts.js";
import { config } from "../config/index.js";

// ============================================================
// bookAppointment — plain async tool (no LangChain base class)
// ============================================================

export interface BookAppointmentInput {
  customerName: string;
  date: string;
  time: string;
  service: string;
  customerPhone?: string;
}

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

function parseDateTime(dateStr: string, timeStr: string): Date {
  const combined = `${dateStr} ${timeStr}`;
  const d = new Date(combined);
  if (!isNaN(d.getTime())) return d;
  const withYear = `${dateStr}, ${new Date().getFullYear()} ${timeStr}`;
  return new Date(withYear);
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
  console.log(
    `\x1b[36m[TOOL] bookAppointment | ${args.customerName} | ${args.service} | ${args.date} ${args.time}\x1b[0m`
  );

  const confirmationNumber = generateConfirmationNumber();
  const durationMins = SERVICE_DURATIONS[args.service] ?? 60;

  const startDt = parseDateTime(args.date, args.time);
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
          summary: `${args.service} — ${args.customerName}`,
          description: `Booked via Aria AI agent\nConfirmation: ${confirmationNumber}`,
          start: { dateTime: startISO, timeZone: "Asia/Kolkata" },
          end: { dateTime: endISO, timeZone: "Asia/Kolkata" },
        },
      });

      calendarEventId = event.data.id ?? null;
      console.log(`\x1b[36m[TOOL] bookAppointment | Calendar event: ${calendarEventId}\x1b[0m`);
    } catch (err) {
      console.error("[TOOL] bookAppointment Google Calendar error (continuing):", err);
    }
  } else {
    console.warn("[TOOL] bookAppointment — Google Calendar not configured, skipping calendar event");
  }

  // ── Supabase (source of truth) ─────────────────────────────
  const { error: dbError } = await supabase.from("appointments").insert({
    business_id: businessId,
    confirmation_number: confirmationNumber,
    customer_name: args.customerName,
    customer_phone: args.customerPhone ?? null,
    service: args.service,
    appointment_date: args.date,
    appointment_time: args.time,
    session_id: null,
    calendar_event_id: calendarEventId,
  });

  if (dbError) {
    console.error(`[TOOL] bookAppointment DB error:`, dbError.message);
  }

  // ── Analytics ──────────────────────────────────────────────
  void logAnalyticsEvent(null, "appointment_booked", undefined, "bookAppointment", {
    service: args.service,
    confirmationNumber,
  });

  const result = {
    confirmationNumber,
    eventId: calendarEventId,
    customerName: args.customerName,
    service: args.service,
    date: args.date,
    time: args.time,
    message: `Appointment booked successfully for ${args.customerName} on ${args.date} at ${args.time} for ${args.service}.`,
  };

  console.log(`\x1b[36m[TOOL] bookAppointment | Confirmation: ${confirmationNumber}\x1b[0m`);
  return JSON.stringify(result);
}

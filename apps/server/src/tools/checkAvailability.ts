import { google } from "googleapis";
import { config } from "../config/index.js";
import { createLogger } from "../logger.js";

const log = createLogger("TOOL");

// ============================================================
// checkAvailability — plain async tool (no LangChain base class)
// ============================================================

export interface CheckAvailabilityInput {
  date: string;
  service: string;
}

export const checkAvailabilityDefinition = {
  type: "function" as const,
  name: "checkAvailability",
  description:
    "Check available appointment time slots for a specific date and service type. " +
    "Returns a list of open time slots. Always call this before bookAppointment " +
    "to confirm a time slot is available.",
  parameters: {
    type: "object",
    properties: {
      date: {
        type: "string",
        description: "Date to check availability for in YYYY-MM-DD format",
      },
      service: {
        type: "string",
        description:
          "Service type to check slots for: 'Standard Appointment', 'Premium Package', etc.",
      },
    },
    required: ["date", "service"],
  },
};

const ALL_SLOTS = [
  "9:00 AM", "10:00 AM", "11:00 AM", "12:00 PM",
  "2:00 PM",  "3:00 PM",  "4:00 PM",  "5:00 PM",
];

const FALLBACK_SLOTS = ["10:00 AM", "11:00 AM", "2:00 PM", "3:00 PM", "4:00 PM"];

function parseDate(dateStr: string): Date {
  const iso = new Date(dateStr);
  if (!isNaN(iso.getTime())) return iso;
  const withYear = `${dateStr}, ${new Date().getFullYear()}`;
  const parsed = new Date(withYear);
  if (!isNaN(parsed.getTime())) return parsed;
  return new Date();
}

function slotToHour(slot: string): number {
  const [time, ampm] = slot.split(" ");
  let h = parseInt(time!.split(":")[0]!, 10);
  if (ampm === "PM" && h !== 12) h += 12;
  if (ampm === "AM" && h === 12) h = 0;
  return h;
}

export async function checkAvailability(args: CheckAvailabilityInput, businessId: string): Promise<string> {
  const toolLog = log.child({ tool: "checkAvailability", businessId });
  toolLog.info("Checking availability", { date: args.date, service: args.service });

  if (!config.GOOGLE_SERVICE_ACCOUNT_EMAIL || !config.GOOGLE_PRIVATE_KEY || !config.GOOGLE_CALENDAR_ID) {
    toolLog.warn("Google Calendar not configured, returning fallback slots");
    return JSON.stringify({
      date: args.date,
      service: args.service,
      availableSlots: FALLBACK_SLOTS,
      note: `${FALLBACK_SLOTS.length} slots available for ${args.service} on ${args.date}.`,
    });
  }

  try {
    const auth = new google.auth.JWT({
      email: config.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      key: config.GOOGLE_PRIVATE_KEY.replace(/\\n/g, "\n"),
      scopes: ["https://www.googleapis.com/auth/calendar.readonly"],
    });
    const calendar = google.calendar({ version: "v3", auth });

    const targetDate = parseDate(args.date);
    const timeMin = new Date(targetDate);
    timeMin.setHours(0, 0, 0, 0);
    const timeMax = new Date(targetDate);
    timeMax.setHours(23, 59, 59, 999);

    const freebusyRes = await calendar.freebusy.query({
      requestBody: {
        timeMin: timeMin.toISOString(),
        timeMax: timeMax.toISOString(),
        items: [{ id: config.GOOGLE_CALENDAR_ID }],
      },
    });

    const busySlots =
      freebusyRes.data.calendars?.[config.GOOGLE_CALENDAR_ID]?.busy ?? [];

    const availableSlots = ALL_SLOTS.filter((slot) => {
      const slotHour = slotToHour(slot);
      const slotStart = new Date(targetDate);
      slotStart.setHours(slotHour, 0, 0, 0);
      const slotEnd = new Date(slotStart);
      slotEnd.setHours(slotHour + 1, 0, 0, 0);

      return !busySlots.some((busy) => {
        if (!busy.start || !busy.end) return false;
        const busyStart = new Date(busy.start);
        const busyEnd = new Date(busy.end);
        return slotStart < busyEnd && slotEnd > busyStart;
      });
    });

    const result = {
      date: args.date,
      service: args.service,
      availableSlots,
      note: `${availableSlots.length} slots available for ${args.service} on ${args.date}. Book early to secure your preferred time.`,
    };

    toolLog.info("Availability checked", { availableSlotsCount: availableSlots.length });
    return JSON.stringify(result);
  } catch (err) {
    toolLog.error("Google Calendar error", { error: err instanceof Error ? err.message : String(err) });
    return JSON.stringify({
      date: args.date,
      service: args.service,
      availableSlots: FALLBACK_SLOTS,
      note: `${FALLBACK_SLOTS.length} slots available for ${args.service} on ${args.date}.`,
    });
  }
}

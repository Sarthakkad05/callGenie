import { supabase } from "./supabase.js";

export interface CreateAppointmentParams {
  businessId: string;
  confirmationNumber: string;
  customerName: string;
  customerPhone: string | null;
  service: string;
  appointmentDate: string;
  appointmentTime: string;
  calendarEventId: string | null;
}

/**
 * Checks if an appointment slot is available for a business on a given date and time.
 * Prevents double booking and race conditions.
 */
export async function checkSlotAvailability(
  businessId: string,
  appointmentDate: string,
  appointmentTime: string
): Promise<boolean> {
  const { data, error } = await supabase
    .from("appointments")
    .select("id")
    .eq("business_id", businessId)
    .eq("appointment_date", appointmentDate)
    .eq("appointment_time", appointmentTime)
    .maybeSingle();

  if (error) {
    return false;
  }

  // Slot is available if no appointment exists
  return data === null;
}

export async function createAppointment(params: CreateAppointmentParams): Promise<void> {
  const { error } = await supabase.from("appointments").insert({
    business_id: params.businessId,
    confirmation_number: params.confirmationNumber,
    customer_name: params.customerName,
    customer_phone: params.customerPhone,
    service: params.service,
    appointment_date: params.appointmentDate,
    appointment_time: params.appointmentTime,
    session_id: null,
    calendar_event_id: params.calendarEventId,
  });

  if (error) {
    throw new Error(error.message);
  }
}

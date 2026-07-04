import { supabase } from "./supabase.js";
import twilio from "twilio";

export interface Business {
  id: string;
  name: string;
  type: string | null;
  owner_email: string;
  twilio_account_sid: string | null;
  twilio_auth_token: string | null;
  twilio_phone_number: string | null;
  agent_name: string;
  agent_voice: string;
  agent_instructions: string | null;
  onboarding_complete: boolean;
  onboarding_step: number;
  created_at: string;
  updated_at: string;
}

export async function getBusinessByPhone(phone: string): Promise<Business | null> {
  const { data, error } = await supabase
    .from("businesses")
    .select("*")
    .eq("twilio_phone_number", phone)
    .single();

  if (error || !data) return null;
  return data as Business;
}

export async function getBusinessById(id: string): Promise<Business | null> {
  const { data, error } = await supabase
    .from("businesses")
    .select("*")
    .eq("id", id)
    .single();

  if (error || !data) return null;
  return data as Business;
}

export async function createBusiness(email: string): Promise<Business> {
  const { data, error } = await supabase
    .from("businesses")
    .insert([{ owner_email: email, name: "New Business" }])
    .select()
    .single();

  if (error) throw new Error("Failed to create business: " + error.message);
  return data as Business;
}

export async function updateBusiness(id: string, data: Partial<Business>): Promise<Business> {
  const { data: updated, error } = await supabase
    .from("businesses")
    .update({ ...data, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select()
    .single();

  if (error) throw new Error("Failed to update business: " + error.message);
  return updated as Business;
}

export async function validateTwilioCredentials(
  accountSid: string,
  authToken: string,
  phoneNumber: string
): Promise<{ valid: boolean; error?: string }> {
  try {
    const client = twilio(accountSid, authToken);
    
    // Validate credentials by fetching the account
    await client.api.accounts(accountSid).fetch();

    // Validate phone number belongs to account
    const numbers = await client.incomingPhoneNumbers.list({ phoneNumber });
    if (numbers.length === 0) {
      return { valid: false, error: "Phone number not found in this Twilio account." };
    }

    return { valid: true };
  } catch (err) {
    return { valid: false, error: err instanceof Error ? err.message : String(err) };
  }
}

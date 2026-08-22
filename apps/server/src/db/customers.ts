import { supabase } from "./supabase.js";

export interface Customer {
  id: string;
  business_id: string;
  name: string;
  email: string | null;
  phone: string | null;
  preferred_service: string | null;
  notes: string | null;
  created_at: string;
}

export async function getCustomerByIdentifier(businessId: string, identifier: string): Promise<Customer | null> {
  const { data, error } = await supabase
    .from("customers")
    .select("*")
    .eq("business_id", businessId)
    .or(`phone.eq.${identifier},email.eq.${identifier}`)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return data as Customer | null;
}

/**
 * Retrieve a paginated list of customers for the dashboard.
 */
export async function getCustomers(
  businessId: string | undefined,
  search: string | undefined,
  limit: number,
  offset: number
): Promise<{ customers: Customer[]; total: number }> {
  let query = supabase
    .from("customers")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (businessId) {
    query = query.eq("business_id", businessId);
  }

  if (search) {
    query = query.or(
      `name.ilike.%${search}%,phone.ilike.%${search}%,email.ilike.%${search}%`
    );
  }

  const { data, error, count } = await query;
  if (error) {
    return { customers: [], total: 0 };
  }
  return { customers: data as Customer[], total: count ?? 0 };
}

/**
 * Create a new customer record.
 */
export async function createCustomer(data: {
  business_id: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  preferred_service: string | null;
  notes: string | null;
}): Promise<{ customer: Customer | null; error?: string }> {
  const { data: inserted, error } = await supabase
    .from("customers")
    .insert(data)
    .select()
    .single();

  if (error) {
    return { customer: null, error: error.message };
  }
  return { customer: inserted as Customer };
}

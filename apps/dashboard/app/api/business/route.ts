import { createClient } from "../../../lib/supabase/server";
import { NextResponse } from "next/server";

/**
 * GET /api/business?email=<email>
 * Looks up (or creates) the business row for the authenticated user's email.
 * Uses the server-side Supabase client with the service role key.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const email = searchParams.get("email");

  if (!email) {
    return NextResponse.json({ error: "email required" }, { status: 400 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

  // Use service role to bypass RLS
  const res = await fetch(
    `${supabaseUrl}/rest/v1/businesses?owner_email=eq.${encodeURIComponent(email)}&limit=1`,
    {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
      },
    }
  );
  const businesses = await res.json();

  if (businesses && businesses.length > 0) {
    return NextResponse.json(businesses[0]);
  }

  // No business found — create one
  const insertRes = await fetch(`${supabaseUrl}/rest/v1/businesses`, {
    method: "POST",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify({
      name: "New Business",
      owner_email: email,
    }),
  });

  const newBusinesses = await insertRes.json();
  if (newBusinesses && newBusinesses.length > 0) {
    return NextResponse.json(newBusinesses[0]);
  }

  return NextResponse.json({ error: "Failed to create business" }, { status: 500 });
}

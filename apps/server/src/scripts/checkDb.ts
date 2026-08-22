import "dotenv/config";
import { supabase } from "../db/supabase.js";

async function listBusinesses() {
  const { data, error } = await supabase.from("businesses").select("*");
  console.log("Error:", error);
  console.log("Found businesses count:", data?.length);
  if (data && data.length > 0) {
    console.log("Business 0:", JSON.stringify(data[0], null, 2));
  }
}

listBusinesses().catch(console.error);

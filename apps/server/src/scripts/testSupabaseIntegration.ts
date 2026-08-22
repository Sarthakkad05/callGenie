import "dotenv/config";
import { handleToolCall } from "../realtime/toolRegistry.js";
import { getBusinessById, getBusinessByPhone } from "../db/businesses.js";

async function testSupabaseIntegration() {
  console.log("Testing Supabase business fetch...");
  const business = await getBusinessById("dcaaf689-9c6a-4b60-9824-6650e5d45481");
  console.log("Fetched Business:", {
    id: business?.id,
    name: business?.name,
    agent_name: business?.agent_name,
    phone: business?.twilio_phone_number,
    instructions: business?.agent_instructions?.slice(0, 100) + "...",
  });

  console.log("\nTesting search_knowledge_base tool with business ID...");
  const kbResult = await handleToolCall(
    "search_knowledge_base",
    { query: "cancellation policy and room discounts" },
    "dcaaf689-9c6a-4b60-9824-6650e5d45481"
  );
  console.log("RAG Output:", kbResult);
}

testSupabaseIntegration().catch(console.error);

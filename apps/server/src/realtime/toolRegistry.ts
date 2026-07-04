import { toolHandlers } from "../tools/index.js";

// ============================================================
// toolRegistry — dispatches Realtime API tool call events
// ============================================================

/**
 * Handle a tool call from the Realtime API.
 * Looks up the handler by name, calls it with parsed args,
 * and returns a JSON result string.
 */
export async function handleToolCall(
  name: string,
  args: Record<string, unknown>,
  businessId: string
): Promise<string> {
  const handler = toolHandlers[name];

  if (!handler) {
    console.error(`[TOOL] Unknown tool called: "${name}"`);
    return JSON.stringify({ error: `Unknown tool: ${name}` });
  }

  const argsPreview = JSON.stringify(args).slice(0, 100);
  console.log(`\x1b[36m[TOOL] ${name} | args: ${argsPreview}\x1b[0m`);

  try {
    const result = await handler(args, businessId);
    const resultPreview = result.slice(0, 100);
    console.log(`\x1b[36m[TOOL] ${name} | result: ${resultPreview}...\x1b[0m`);
    return result;
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    console.error(`[TOOL] ${name} error:`, errorMessage);
    return JSON.stringify({ error: errorMessage });
  }
}

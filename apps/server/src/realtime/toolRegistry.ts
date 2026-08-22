import { toolHandlers } from "../tools/index.js";
import { createLogger } from "../logger.js";

const log = createLogger("TOOL_REG");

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
    log.warn("Unknown tool called", { tool: name, businessId });
    return JSON.stringify({ error: `Unknown tool: ${name}` });
  }

  const argsPreview = JSON.stringify(args).slice(0, 100);
  log.info("Executing tool", { tool: name, argsPreview, businessId });

  try {
    const result = await handler(args, businessId);
    const resultPreview = result.slice(0, 100);
    log.debug("Tool executed successfully", { tool: name, resultPreview, businessId });
    return result;
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    log.error("Tool execution failed", { tool: name, error: errorMessage, businessId });
    return JSON.stringify({ error: errorMessage });
  }
}

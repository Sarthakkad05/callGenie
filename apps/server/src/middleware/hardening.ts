// ============================================================
// middleware/hardening.ts — Production Hardening & Resilience
// ============================================================

import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { createLogger } from "../logger.js";

const log = createLogger("HARDENING");

// In-memory sliding window IP rate limiter
const ipRequestCounts = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 minute
const MAX_REQUESTS_PER_WINDOW = 120;     // 120 requests / minute

/**
 * Fastify hook for sliding window rate limiting on API endpoints.
 */
export async function rateLimiterHook(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  // Skip rate limiting on WebSockets and health checks
  if (request.raw.url === "/health" || request.raw.url?.startsWith("/media-stream") || request.raw.url?.startsWith("/indian/media-stream")) {
    return;
  }

  const ip = request.ip || request.socket.remoteAddress || "127.0.0.1";
  const now = Date.now();

  const record = ipRequestCounts.get(ip);
  if (!record || record.resetAt < now) {
    ipRequestCounts.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return;
  }

  record.count++;
  if (record.count > MAX_REQUESTS_PER_WINDOW) {
    log.warn("Rate limit exceeded", { ip, count: record.count });
    return reply.status(429).send({
      error: "Too Many Requests",
      message: "Rate limit exceeded. Please try again later.",
      retryAfterSeconds: Math.ceil((record.resetAt - now) / 1000),
    }) as unknown as void;
  }
}

/**
 * Wraps an async operation with a timeout guard (circuit breaker fallback).
 */
export async function withTimeout<T>(
  operation: Promise<T>,
  timeoutMs: number,
  fallbackValue: T,
  operationName: string = "Operation"
): Promise<T> {
  let timeoutId: NodeJS.Timeout;

  const timeoutPromise = new Promise<T>((resolve) => {
    timeoutId = setTimeout(() => {
      log.warn(`${operationName} timed out after ${timeoutMs}ms, executing fallback`);
      resolve(fallbackValue);
    }, timeoutMs);
  });

  try {
    const result = await Promise.race([operation, timeoutPromise]);
    clearTimeout(timeoutId!);
    return result;
  } catch (err) {
    clearTimeout(timeoutId!);
    log.error(`${operationName} failed with error`, { error: err instanceof Error ? err.message : String(err) });
    return fallbackValue;
  }
}

/**
 * Registers SIGINT and SIGTERM handlers for graceful server shutdown.
 */
export function setupGracefulShutdown(app: FastifyInstance): void {
  const shutdown = async (signal: string) => {
    log.info(`Received ${signal}, starting graceful shutdown...`);
    try {
      await app.close();
      log.info("Server closed successfully. Exiting process.");
      process.exit(0);
    } catch (err) {
      log.error("Error during graceful shutdown", { error: err instanceof Error ? err.message : String(err) });
      process.exit(1);
    }
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

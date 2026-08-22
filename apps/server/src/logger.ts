// ============================================================
// logger.ts — structured, context-aware application logger
//
// Development (NODE_ENV != "production"):
//   Colored, human-readable output:
//   [INFO ] [CALL      ] State: CONNECTING -> LISTENING  callId=CA123
//
// Production (NODE_ENV = "production"):
//   JSON lines, one object per entry:
//   {"ts":"...","level":"info","component":"CALL","callId":"CA123","message":"..."}
//
// Log level controlled by LOG_LEVEL env var (debug|info|warn|error).
// Defaults: debug in development, info in production.
//
// Usage:
//   const log = createLogger("CALL");
//   log.info("Session started", { callId, businessId });
//
//   // Child logger — binds context to all subsequent entries:
//   this.log = createLogger("CALL").child({ callId, businessId, caller });
//   this.log.info("State transition", { from: "LISTENING", to: "THINKING" });
// ============================================================

export type LogLevel = "debug" | "info" | "warn" | "error";

/**
 * Structured context attached to log entries.
 * Fields are merged when using child loggers.
 */
export interface LogContext {
  callId?: string;
  businessId?: string;
  caller?: string;
  [key: string]: unknown;
}

export interface Logger {
  debug(msg: string, ctx?: LogContext): void;
  info(msg: string, ctx?: LogContext): void;
  warn(msg: string, ctx?: LogContext): void;
  error(msg: string, ctx?: LogContext): void;
  /** Return a new logger with additional fields bound to every entry. */
  child(ctx: LogContext): Logger;
}

// ── Internal helpers ──────────────────────────────────────────

function levelRank(l: LogLevel): number {
  switch (l) {
    case "debug": return 0;
    case "info":  return 1;
    case "warn":  return 2;
    case "error": return 3;
  }
}

function resolveMinLevel(): LogLevel {
  const env = process.env["LOG_LEVEL"];
  if (env === "debug" || env === "info" || env === "warn" || env === "error") {
    return env;
  }
  return process.env["NODE_ENV"] === "production" ? "info" : "debug";
}

const IS_PROD = process.env["NODE_ENV"] === "production";

// ANSI escape codes — used only in development
const A = {
  reset:  "\x1b[0m",
  bold:   "\x1b[1m",
  dim:    "\x1b[2m",
  cyan:   "\x1b[36m",
  yellow: "\x1b[33m",
  red:    "\x1b[31m",
} as const;

function levelAnsi(level: LogLevel): string {
  switch (level) {
    case "debug": return A.dim;
    case "info":  return A.cyan;
    case "warn":  return A.yellow;
    case "error": return A.red;
  }
}

function formatDevCtx(ctx: LogContext): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(ctx)) {
    if (v !== undefined && v !== null) {
      parts.push(`${A.dim}${k}${A.reset}=${String(v)}`);
    }
  }
  return parts.length ? `  ${parts.join("  ")}` : "";
}

function emit(
  level: LogLevel,
  component: string,
  msg: string,
  ctx?: LogContext
): void {
  if (levelRank(level) < levelRank(resolveMinLevel())) return;

  let line: string;

  if (IS_PROD) {
    // Structured JSON — suitable for log aggregation (Datadog, CloudWatch, etc.)
    line = JSON.stringify({
      ts:        new Date().toISOString(),
      level,
      component,
      message:   msg,
      ...ctx,
    });
  } else {
    const color   = levelAnsi(level);
    const lvlPart = `${color}[${level.toUpperCase().padEnd(5)}]${A.reset}`;
    const cmpPart = `${A.bold}[${component.padEnd(10)}]${A.reset}`;
    const ctxPart = ctx && Object.keys(ctx).length > 0 ? formatDevCtx(ctx) : "";
    line = `${lvlPart} ${cmpPart} ${msg}${ctxPart}`;
  }

  if (level === "error") console.error(line);
  else console.log(line);
}

// ── Logger implementation ─────────────────────────────────────

class LoggerImpl implements Logger {
  constructor(
    private readonly component: string,
    private readonly bound: LogContext = {}
  ) {}

  private merge(extra?: LogContext): LogContext | undefined {
    const merged = { ...this.bound, ...extra };
    return Object.keys(merged).length > 0 ? merged : undefined;
  }

  debug(msg: string, ctx?: LogContext): void { emit("debug", this.component, msg, this.merge(ctx)); }
  info(msg: string,  ctx?: LogContext): void { emit("info",  this.component, msg, this.merge(ctx)); }
  warn(msg: string,  ctx?: LogContext): void { emit("warn",  this.component, msg, this.merge(ctx)); }
  error(msg: string, ctx?: LogContext): void { emit("error", this.component, msg, this.merge(ctx)); }

  child(ctx: LogContext): Logger {
    return new LoggerImpl(this.component, { ...this.bound, ...ctx });
  }
}

// ── Public API ────────────────────────────────────────────────

/**
 * Create a component-scoped logger.
 *
 * @param component  Short identifier shown in log prefix (e.g. "CALL", "WS", "REALTIME")
 * @param ctx        Optional context bound to every entry from this logger
 */
export function createLogger(component: string, ctx?: LogContext): Logger {
  return new LoggerImpl(component.toUpperCase(), ctx ?? {});
}

/** Root application logger for server startup messages. */
export const logger: Logger = createLogger("APP");

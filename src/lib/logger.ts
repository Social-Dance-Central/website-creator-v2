type LogLevel = "debug" | "info" | "warn" | "error";

type LogContext = Record<string, unknown>;

/**
 * `JSON.stringify` replacer that makes `Error` values legible. An `Error`'s
 * `message`/`stack`/`name` are non-enumerable, so a plain `JSON.stringify(err)`
 * yields `{}` — silently discarding the real failure. Serialize them explicitly
 * so logs like `logger.error("…", { error })` show the actual message.
 */
function errorReplacer(_key: string, value: unknown): unknown {
  if (value instanceof Error) {
    return { name: value.name, message: value.message, stack: value.stack };
  }
  return value;
}

/**
 * Emit one structured JSON line per call: `{ level, time, msg, ...context }`.
 * A single parseable object (rather than a `[LEVEL] msg {json}` string) keeps
 * the browser console output machine-readable and consistent with the server's
 * pino logs; client-side error *shipping* is handled separately by Sentry.
 */
function emit(level: LogLevel, message: string, context?: LogContext): string {
  const record: Record<string, unknown> = {
    level,
    time: new Date().toISOString(),
    msg: message,
    ...context,
  };
  return JSON.stringify(record, errorReplacer);
}

export const logger = {
  debug(message: string, context?: LogContext): void {
    if (import.meta.env.DEV) {
      // eslint-disable-next-line no-console
      console.debug(emit("debug", message, context));
    }
  },
  info(message: string, context?: LogContext): void {
    // eslint-disable-next-line no-console
    console.info(emit("info", message, context));
  },
  warn(message: string, context?: LogContext): void {
    // eslint-disable-next-line no-console
    console.warn(emit("warn", message, context));
  },
  error(message: string, context?: LogContext): void {
    // eslint-disable-next-line no-console
    console.error(emit("error", message, context));
  },
};

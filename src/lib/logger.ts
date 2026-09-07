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

function formatMessage(level: LogLevel, message: string, context?: LogContext): string {
  const parts = [`[${level.toUpperCase()}]`, message];
  if (context) parts.push(JSON.stringify(context, errorReplacer));
  return parts.join(" ");
}

export const logger = {
  debug(message: string, context?: LogContext): void {
    if (import.meta.env.DEV) {
      // eslint-disable-next-line no-console
      console.debug(formatMessage("debug", message, context));
    }
  },
  info(message: string, context?: LogContext): void {
    // eslint-disable-next-line no-console
    console.info(formatMessage("info", message, context));
  },
  warn(message: string, context?: LogContext): void {
    // eslint-disable-next-line no-console
    console.warn(formatMessage("warn", message, context));
  },
  error(message: string, context?: LogContext): void {
    // eslint-disable-next-line no-console
    console.error(formatMessage("error", message, context));
  },
};

type LogLevel = "debug" | "info" | "warn" | "error";

type LogContext = Record<string, unknown>;

function formatMessage(level: LogLevel, message: string, context?: LogContext): string {
  const parts = [`[${level.toUpperCase()}]`, message];
  if (context) parts.push(JSON.stringify(context));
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

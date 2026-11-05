import { AsyncLocalStorage } from "node:async_hooks";
import type { DestinationStream } from "pino";
import pino, { type Logger, type LoggerOptions } from "pino";

/**
 * Structured JSON logging for the server (web + worker).
 *
 * Every log line is a single JSON object: `{ level, time, msg, service, … }`.
 * Railway captures stdout verbatim, so JSON lines become queryable there — the
 * old ad-hoc `[tag] message` strings were not.
 *
 * Correlation is carried through an `AsyncLocalStorage` child logger rather than
 * threaded as an argument: a request-scoped (web) or job-scoped (worker) child
 * is bound once via `runWithLogger(...)`, and every `getLogger()` call deeper in
 * the stack inherits its `requestId` / `jobId` automatically. This is what lets
 * a client's `x-request-id` map to every server log line for that request.
 */

const isProd = process.env.NODE_ENV === "production";
/**
 * Vitest sets `VITEST`. The server logger then defaults to `silent`: thousands of JSON
 * lines for failures the tests provoke on purpose buried the `[flaky]` lines and real
 * failures in the test log. An explicit LOG_LEVEL still wins (LOG_LEVEL=debug npx vitest
 * to see them), and tests that assert on log output build their own logger with a
 * destination stream (setRootLogger(service, stream) is never silenced). It is a default, not
 * an env value, because `LOG_LEVEL` is validated against pino's real levels by the
 * env schemas, which "silent" would fail.
 */
const isTest = process.env.VITEST === "true";

/** Fields whose values must never reach the logs. Pino redacts these in place. */
const REDACT_PATHS = [
  // express.json() attaches the raw request body to parsing errors.
  "err.body",
  "req.headers.authorization",
  "req.headers.cookie",
  "authorization",
  "password",
  "*.password",
  "serviceRoleKey",
  "SUPABASE_SERVICE_ROLE_KEY",
  "apiKey",
  "token",
];

function baseOptions(service: string, captured = false): LoggerOptions {
  return {
    // `debug` in dev, `info` in prod, `silent` under vitest; overridable via LOG_LEVEL.
    level: process.env.LOG_LEVEL || (isProd ? "info" : isTest && !captured ? "silent" : "debug"),
    base: { service },
    // ISO timestamps (human-scannable in Railway) instead of epoch millis.
    timestamp: pino.stdTimeFunctions.isoTime,
    // Expand `err` to { type, message, stack } — a plain object drops the stack
    // because Error's message/stack are non-enumerable.
    serializers: { err: pino.stdSerializers.err },
    redact: { paths: REDACT_PATHS, remove: false },
  };
}

/**
 * Process-global root logger. Each entrypoint (`server/web/index.ts`,
 * `server/worker/index.ts`) calls `setRootLogger("web" | "worker")` at boot to
 * tag every line with its service. Shared modules imported by both processes
 * (`server/shared/*`) just call `getLogger()` and pick up whichever root the
 * running process installed.
 */
let rootLogger: Logger = pino(baseOptions("app"));

/**
 * Install the process root logger tagged with `service`. An optional
 * `destination` stream is used by tests to capture emitted lines (production
 * omits it and pino writes JSON to stdout, which Railway collects).
 */
export function setRootLogger(service: string, destination?: DestinationStream): Logger {
  rootLogger = destination
    ? pino(baseOptions(service, true), destination)
    : pino(baseOptions(service));
  return rootLogger;
}

const store = new AsyncLocalStorage<{ logger: Logger }>();

/** The active request/job-scoped logger, or the process root outside any scope. */
export function getLogger(): Logger {
  return store.getStore()?.logger ?? rootLogger;
}

/**
 * Run `fn` with a child logger bound to `bindings` (e.g. `{ requestId }` for a
 * web request, `{ jobId, queue }` for a worker job). Every `getLogger()` call
 * inside `fn` — including across `await` boundaries and in nested modules —
 * returns that child, so all logs for the unit of work share the same fields.
 */
export function runWithLogger<T>(bindings: Record<string, unknown>, fn: () => T): T {
  return store.run({ logger: getLogger().child(bindings) }, fn);
}

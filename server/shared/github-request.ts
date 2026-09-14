import { getLogger } from "./logger.js";

/** Bounded GitHub requests, including response bodies and retry delays. */
export async function fetchWithRetry(
  url: string,
  options: RequestInit = {},
  label = "GitHub API",
  timeoutMs = 30_000,
): Promise<Response> {
  const { origin, pathname } = new URL(url);
  if (origin !== "https://api.github.com") throw new Error("Invalid GitHub API origin");
  for (let attempt = 0; attempt <= 3; attempt++) {
    const controller = new AbortController();
    const signal = options.signal ? AbortSignal.any([options.signal, controller.signal]) : controller.signal;
    const timer = setTimeout(() => { controller.abort(); }, timeoutMs);
    const attemptStartedAt = Date.now();
    let response: Response;
    try {
      response = await fetch(url, { ...options, redirect: "error", signal });
      // Consume under the same deadline: clearing the timer after headers leaves
      // JSON/body reads able to hang indefinitely. GitHub payloads are bounded.
      if (response.body) {
        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let bytes = 0;
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          bytes += value.byteLength;
          if (bytes > 16 * 1024 * 1024) {
            await reader.cancel();
            throw new Error("GitHub response exceeds 16 MB");
          }
          chunks.push(value);
        }
        response = new Response(Buffer.concat(chunks), {
          status: response.status, statusText: response.statusText, headers: response.headers,
        });
      }
    } catch (error) {
      if (options.signal?.aborted) throw error;
      if (attempt === 3) throw new Error(`${label} request failed`, { cause: error });
      const delay = 1000 * 2 ** attempt;
      getLogger().warn({ label, path: pathname, attempt, delayMs: delay, reason: "network-error" }, "github backoff");
      await new Promise(resolve => setTimeout(resolve, delay));
      continue;
    } finally {
      clearTimeout(timer);
    }
    // A slow-but-successful response never trips the backoff logs below (no 429 /
    // Retry-After), so it would otherwise be invisible. GitHub can hold a request
    // open for tens of seconds under a secondary/abuse limit right up to our
    // `timeoutMs` abort — surface it so a slow publish can be traced to the call.
    const elapsedMs = Date.now() - attemptStartedAt;
    if (elapsedMs > 5000) {
      getLogger().warn({ label, path: pathname, attempt, status: response.status, durationMs: elapsedMs }, "github slow response");
    }

    const retryAfter = response.headers.get("retry-after");
    const retryable = response.status >= 500 || response.status === 429 || (response.status === 403 && retryAfter !== null);
    if (!retryable || attempt === 3) return response;
    const seconds = retryAfter === null ? NaN : Number(retryAfter);
    const requestedDelay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(retryAfter ?? "") - Date.now();
    const delay = Math.min(60_000, Math.max(1000 * 2 ** attempt, Number.isFinite(requestedDelay) ? requestedDelay : 0));
    getLogger().warn(
      { label, path: pathname, attempt, status: response.status, retryAfter, delayMs: delay, reason: "rate-limit-or-5xx" },
      "github backoff",
    );
    await new Promise(resolve => setTimeout(resolve, delay));
  }
  throw new Error(`${label} retries exhausted`);
}

/**
 * @file server/web/services/health-checks.ts
 * @description Readiness probes for the web server's backing dependencies.
 *
 * Liveness (`/health`) only proves the process is up. Readiness (`/readiness`)
 * additionally verifies the app can actually serve traffic by doing a real
 * round-trip to each backing service:
 *   - Postgres (via the shared pg-boss pool) — the queue backend for exports.
 *   - Supabase (PostgREST) — the primary datastore.
 *   - R2 — the sole media store (no fallback), so it gates readiness too.
 *
 * All three are gating: if any configured dependency is unreachable, the server
 * is not ready. Probes run in parallel and each is bounded by a timeout so a
 * hung dependency can't hang the endpoint.
 */

import { createClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";
import { checkQueueConnection, isQueueConfigured } from "./job-queue.js";
import { checkR2Connection, isR2MediaConfigured } from "../../shared/r2-media.js";

/** Per-probe timeout. Kept short so /readiness stays responsive under a stall. */
const PROBE_TIMEOUT_MS = 2_500;

export type CheckStatus = "up" | "down" | "not_configured";

export interface CheckResult {
  name: string;
  status: CheckStatus;
  gating: boolean;
  latencyMs: number;
  error?: string;
}

export interface ReadinessResult {
  ready: boolean;
  checks: CheckResult[];
}

/** Reject and cancel the transport if `p` doesn't settle within `ms`. */
function withTimeout<T>(p: Promise<T>, ms: number, controller: AbortController): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`timed out after ${String(ms)}ms`));
      controller.abort();
    }, ms);
    p.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      },
    );
  });
}

/** Live PostgREST round-trip using the service-role client. */
async function checkSupabase(signal: AbortSignal): Promise<void> {
  const url = env.VITE_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase is not configured");
  const supabase = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  const { error } = await supabase.from("export_jobs").select("id").limit(1).abortSignal(signal);
  if (error) throw new Error(error.message);
}

interface ProbeSpec {
  name: string;
  configured: boolean;
  run: (signal: AbortSignal) => Promise<void>;
}

// Keep even a timed-out result until the underlying operation has settled.
// pg-boss cannot accept an AbortSignal; its pool deadlines release the work.
const activeProbes = new Map<string, Promise<void>>();

/** Share unfinished dependency work across concurrent and subsequent polls. */
function runProbe(probe: ProbeSpec): Promise<void> {
  const active = activeProbes.get(probe.name);
  if (active) return active;

  const controller = new AbortController();
  const work = Promise.resolve().then(() => probe.run(controller.signal));
  const result = withTimeout(work, PROBE_TIMEOUT_MS, controller);
  activeProbes.set(probe.name, result);
  const cleanup = () => { activeProbes.delete(probe.name); };
  void work.then(cleanup, cleanup);
  return result;
}

/**
 * Run every dependency probe in parallel (each timeout-bounded) and classify the
 * results. Overall readiness is true only when every gating dependency is `up`;
 * a gating dependency that is `not_configured` or `down` makes the server not
 * ready (the app can't function without it).
 */
export async function runReadinessChecks(): Promise<ReadinessResult> {
  const probes: ProbeSpec[] = [
    { name: "postgres", configured: isQueueConfigured(), run: checkQueueConnection },
    {
      name: "supabase",
      configured: Boolean(env.VITE_SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY),
      run: checkSupabase,
    },
    { name: "r2", configured: isR2MediaConfigured(), run: checkR2Connection },
  ];

  const checks = await Promise.all(
    probes.map(async (probe): Promise<CheckResult> => {
      const base = { name: probe.name, gating: true as const };
      if (!probe.configured) {
        return { ...base, status: "not_configured", latencyMs: 0 };
      }
      const started = process.hrtime.bigint();
      try {
        await runProbe(probe);
        return { ...base, status: "up", latencyMs: elapsedMs(started) };
      } catch (err) {
        return {
          ...base,
          status: "down",
          latencyMs: elapsedMs(started),
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }),
  );

  const ready = checks.every((c) => !c.gating || c.status === "up");
  return { ready, checks };
}

/** Milliseconds elapsed since an `hrtime.bigint()` mark, rounded to an integer. */
function elapsedMs(startedNs: bigint): number {
  return Number((process.hrtime.bigint() - startedNs) / 1_000_000n);
}

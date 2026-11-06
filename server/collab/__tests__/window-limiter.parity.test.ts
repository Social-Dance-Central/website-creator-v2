// @vitest-environment node
/**
 * The collab server's fixed-window limiter (`createFixedWindowRateLimiter`) and the
 * exported server.js one (`makeWindowLimiter` in server/worker/templates/server/core.mjs)
 * document the same policy: a fixed window per key, expired keys swept off the front, and
 * the OLDEST key evicted (never a new one refused) when `maxKeys` are tracked. This runs
 * both over the same sequence of keys and clock ticks and expects the same allow/deny
 * answers. The exported contact-form limit is also a hand copy of the editor server's
 * `formLimiter` (express-rate-limit): its window and maximum must stay equal.
 */
import { readFileSync } from "node:fs";
import { isIP } from "node:net";
import path from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { createFixedWindowRateLimiter } from "../collab-server.js";
import { generateServerJs } from "../../worker/templates/scaffold.js";

interface LimiterOptions { windowMs: number; max: number; maxKeys: number }

function exportedLimiter(options: LimiterOptions, clock: { now: number }): (key: string) => boolean {
  const js = generateServerJs("www.example.com");
  const start = js.indexOf("// ---WINDOW_LIMITER_START---");
  const end = js.indexOf("// ---WINDOW_LIMITER_END---");
  if (start < 0 || end < 0) throw new Error("Generated window limiter block not found");
  const { makeWindowLimiter } = runInNewContext(
    `${js.slice(start, end).replace(/^export /gm, "")}\n({ makeWindowLimiter });`,
    { Date: { now: () => clock.now }, isIP, process: { env: {} } },
  ) as { makeWindowLimiter: (o: LimiterOptions) => (key: string) => boolean };
  return makeWindowLimiter(options);
}

/** [advance the clock by ms, then hit this key] */
type Step = [number, string];

function run(options: LimiterOptions, steps: Step[]): { collab: boolean[]; exported: boolean[] } {
  const clock = { now: 1_000_000 };
  const collab = createFixedWindowRateLimiter({ ...options, now: () => clock.now });
  const exported = exportedLimiter(options, clock);
  const collabAllowed: boolean[] = [];
  const exportedAllowed: boolean[] = [];
  for (const [advance, key] of steps) {
    clock.now += advance;
    collabAllowed.push(collab.consume(key).allowed);
    exportedAllowed.push(!exported(key));
  }
  return { collab: collabAllowed, exported: exportedAllowed };
}

describe("fixed-window limiter (collab vs exported server.js)", () => {
  it("allows max hits per window, refuses the rest, and starts over after the window", () => {
    const steps: Step[] = [
      [0, "203.0.113.1"], [1, "203.0.113.1"], [1, "203.0.113.1"], [1, "203.0.113.2"],
      [500, "203.0.113.1"], [499, "203.0.113.1"], [1, "203.0.113.1"], [0, "203.0.113.2"],
    ];
    const { collab, exported } = run({ windowMs: 1_000, max: 2, maxKeys: 100 }, steps);
    expect(collab).toEqual(exported);
    expect(collab).toEqual([true, true, false, true, false, true, true, true]);
  });

  it("evicts the oldest key, never refuses a new one, when the table is full", () => {
    const steps: Step[] = [
      [0, "198.51.100.1"], [0, "198.51.100.1"], [1, "198.51.100.2"], [1, "198.51.100.3"],
      // .1 was evicted by .3 (oldest first), so it starts a fresh window; .3 is still
      // counted. After the window everything is swept; .5 evicts .2, and .4 keeps its count.
      [1, "198.51.100.1"], [1, "198.51.100.1"], [1, "198.51.100.3"], [1, "198.51.100.3"],
      [2_000, "198.51.100.2"], [0, "198.51.100.4"], [0, "198.51.100.5"], [0, "198.51.100.4"],
    ];
    const { collab, exported } = run({ windowMs: 1_000, max: 1, maxKeys: 2 }, steps);
    expect(collab).toEqual(exported);
    expect(collab).toEqual([true, false, true, true, true, false, false, false, true, true, true, false]);
  });

  it("the exported contact-form limit has the editor formLimiter's window and maximum", () => {
    const root = path.resolve(__dirname, "../../..");
    const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");
    /** `windowMs` and `max` of the options object that follows `marker`, evaluated (plain arithmetic). */
    const options = (source: string, marker: string) => {
      const at = source.indexOf(marker);
      expect(at, marker).toBeGreaterThan(-1);
      const body = source.slice(at, source.indexOf("}", at));
      const value = (key: string) => {
        // eslint-disable-next-line security/detect-non-literal-regexp -- the key is one of two literals in this test
        const m = new RegExp(`\\b${key}:\\s*([\\d\\s*+]+)`).exec(body);
        expect(m, `${marker} sets ${key}`).not.toBeNull();
        return (m?.[1] ?? "").split("*").reduce((product, factor) => product * Number(factor.trim()), 1);
      };
      return { windowMs: value("windowMs"), max: value("max") };
    };
    const editor = options(read("server/web/middleware/rate-limit.ts"), "export const formLimiter = rateLimit({");
    const exported = options(read("server/worker/templates/server/forms.mjs"), "const formLimited = makeWindowLimiter({");
    expect(exported).toEqual(editor);
    expect(editor).toEqual({ windowMs: 15 * 60 * 1000, max: 5 });
  });
});

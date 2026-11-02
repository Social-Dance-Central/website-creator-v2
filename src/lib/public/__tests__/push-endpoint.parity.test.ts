import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PUSH_ENDPOINT_RE } from "../attendee-api.ts";

/**
 * The push-service allowlist (which hosts a stored Web Push endpoint may point at) is
 * written three times: the attendee client (`PUSH_ENDPOINT_RE`), the exported server's
 * `push.mjs` (the SSRF guard before any push service is contacted), and the SQL CHECK
 * on `push_subscriptions.endpoint`. They cannot import each other. This reads the real
 * files — taking the LATEST migration that defines the SQL pattern, since a later
 * schema may tighten it — so a one-sided edit fails here, not in production.
 */
const root = path.resolve(import.meta.dirname, "../../../..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");
const unescapeSlashes = (source: string | undefined) => (source ?? "").replace(/\\\//g, "/");

const SQL_PATTERN = /endpoint ~ '([^']+)'/;
function latestSqlPattern(): { file: string; pattern: string } {
  const dir = path.join(root, "supabase-app/migrations");
  const defining = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .filter((f) => SQL_PATTERN.test(read(`supabase-app/migrations/${f}`)));
  const file = defining.at(-1) ?? "";
  return { file, pattern: SQL_PATTERN.exec(read(`supabase-app/migrations/${file}`))?.[1] ?? "" };
}

describe("push endpoint allowlist parity (client, exported server, SQL)", () => {
  const sql = latestSqlPattern();
  const serverSource = /const PUSH_ENDPOINT_RE = \/(.+)\/;/.exec(read("server/worker/templates/server/push.mjs"))?.[1];

  it("finds the SQL pattern and the server pattern (guards against a silently vacuous test)", () => {
    expect(sql.file).not.toBe("");
    expect(sql.pattern.startsWith("^https://")).toBe(true);
    expect(serverSource).toBeTruthy();
  });

  it("uses the same pattern in the latest migration, the generated setup.sql, the server and the client", () => {
    expect(read("supabase-app/setup.sql")).toContain(`endpoint ~ '${sql.pattern}'`);
    expect(unescapeSlashes(serverSource)).toBe(sql.pattern);
    expect(unescapeSlashes(PUSH_ENDPOINT_RE.source)).toBe(sql.pattern);
  });

  it("accepts the real push services and rejects look-alikes", () => {
    const accepted = [
      "https://fcm.googleapis.com/fcm/send/abc",
      "https://updates.push.services.mozilla.com/wpush/v2/abc",
      "https://web.push.apple.com/abc",
      "https://wns2-par02p.notify.windows.com:443/w/?token=x",
    ];
    const rejected = [
      "http://fcm.googleapis.com/fcm/send/abc",
      "https://fcm.googleapis.com.evil.example/x",
      "https://evil.example/fcm.googleapis.com/",
      "https://push.apple.com/abc",
      "https://169.254.169.254/",
    ];
    for (const url of accepted) expect(PUSH_ENDPOINT_RE.test(url), url).toBe(true);
    for (const url of rejected) expect(PUSH_ENDPOINT_RE.test(url), url).toBe(false);
  });
});

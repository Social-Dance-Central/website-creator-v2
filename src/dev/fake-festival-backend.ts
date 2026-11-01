/**
 * @file fake-festival-backend.ts
 * @description In-memory stand-in for a festival project's Auth + REST and the
 * published app's push routes, for the dev editor harness (`?notifications=1`).
 * `installFakeFestivalBackend()` wraps window.fetch for the two fake origins only
 * and returns a restore function that puts the original fetch back; the harness
 * calls it from an effect so the patch never outlives the preview. Any code is
 * accepted at sign-in; announcements persist while installed. Dev-only; never
 * imported by product code.
 */

export const FAKE_BACKEND_URL = "https://abcdefghijklmnopqrst.supabase.co";
export const FAKE_APP_ORIGIN = "https://app.festival.test";
/** Shaped like a VAPID public key (65-byte point, base64url): enough for the editor's checks. */
export const FAKE_PUSH_PUBLIC_KEY = "B" + "A".repeat(86);

/**
 * Wrap window.fetch with the fake backend (the two fake origins only; every other
 * request goes to the real fetch). Returns a restore function that puts the fetch
 * that was in place before back, unless something else has wrapped it since.
 */
export function installFakeFestivalBackend(): () => void {
  const announcements: Array<Record<string, unknown>> = [
    { id: "n1", title: "Doors open at 18:00", body: "Registration is on the first floor.", url: null, publish_at: new Date(Date.now() - 3600_000).toISOString(), created_at: new Date(Date.now() - 3600_000).toISOString(), sent_at: new Date(Date.now() - 3500_000).toISOString(), announcement_deliveries: [{ sent: 118, failed: 2, finished_at: new Date(Date.now() - 3490_000).toISOString() }] },
    { id: "n2", title: "Secret afterparty", body: "Room 2, after the show.", url: "/schedule", publish_at: new Date(Date.now() + 86400_000).toISOString(), created_at: new Date().toISOString(), sent_at: null, announcement_deliveries: [] },
  ];
  let subscribers = 120;
  let stale = 2;
  const previousFetch = window.fetch;
  const realFetch = previousFetch.bind(window);
  const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
  const fakeFetch: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (!url.startsWith(FAKE_BACKEND_URL) && !url.startsWith(FAKE_APP_ORIGIN)) return realFetch(input, init);
    await new Promise((r) => setTimeout(r, 300));
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : {};
    if (url.includes("/auth/v1/otp")) return json({});
    if (url.includes("/auth/v1/verify")) return json({ access_token: "dev", refresh_token: "dev", expires_in: 3600, user: { email: body.email } });
    if (url.includes("/auth/v1/logout")) return json({});
    if (url.includes("/rest/v1/rpc/organizer_push_stats")) return json([{ subscribers, stale }]);
    if (url.includes("/rest/v1/announcements")) {
      const idMatch = /id=eq\.([^&]+)/.exec(url);
      if (method === "POST") {
        const row = { id: `n${String(announcements.length + 1)}`, title: body.title, body: body.body ?? null, url: body.url ?? null, publish_at: body.publish_at ?? new Date().toISOString(), created_at: new Date().toISOString(), sent_at: null, announcement_deliveries: [] };
        announcements.unshift(row);
        return json([row]);
      }
      if (method === "DELETE" && idMatch) {
        const i = announcements.findIndex((a) => a.id === decodeURIComponent(idMatch[1] ?? ""));
        if (i >= 0) announcements.splice(i, 1);
        return new Response(null, { status: 204 });
      }
      return json([...announcements].sort((a, b) => String(b.publish_at).localeCompare(String(a.publish_at))));
    }
    if (url.endsWith("/api/v1/announcements/dispatch")) {
      const due = announcements.filter((a) => !a.sent_at && new Date(String(a.publish_at)).getTime() <= Date.now());
      const results = due.map((a) => { a.sent_at = new Date().toISOString(); a.announcement_deliveries = [{ sent: subscribers - stale, failed: stale, finished_at: a.sent_at }]; return { id: a.id, sent: subscribers - stale, failed: stale }; });
      return json({ ok: true, results });
    }
    if (url.endsWith("/api/v1/push/prune")) {
      const removed = stale;
      subscribers -= stale;
      stale = 0;
      return json({ ok: true, removed, remaining: subscribers });
    }
    return json({ message: "not found" }, 404);
  };
  window.fetch = fakeFetch;
  return () => {
    if (window.fetch === fakeFetch) window.fetch = previousFetch;
  };
}

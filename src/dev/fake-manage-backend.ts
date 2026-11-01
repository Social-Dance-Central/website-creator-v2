/**
 * @file fake-manage-backend.ts
 * @description In-memory fake of the festival project's Auth + REST endpoints for the
 * dev-only `/dev/manage` harness (DevManagePreview). `fakeManageBackend()` returns a
 * standalone fetch implementation handed to `createOrganizerApi({ fetch })`, so it
 * never patches the global fetch. Any emailed code is accepted. Dev-only; never
 * imported by product code.
 */

import type { Attendee } from "@/lib/public/organizer-api";
import { generateWristbandId } from "@/lib/public/wristband-id";

export const FAKE_MANAGE_URL = "https://abcdefghijklmnopqrst.supabase.co";

export function fakeManageBackend(): typeof fetch {
  const rows: Attendee[] = [
    { id: "a1", name: "Ana Dancer", email: "ana@example.com", ticket_id: "TT-1001", wristband_id: generateWristbandId(), profile_public: true, photo_url: null, bio: "Lead & follow", instagram: "ana.dances", website: null, notes: null, wristband_attached_at: new Date().toISOString(), updated_at: new Date().toISOString() },
    { id: "a2", name: "Bea Follower", email: "bea@example.com", ticket_id: "TT-1002", wristband_id: null, profile_public: true, photo_url: null, bio: null, instagram: null, website: null, notes: "VIP", wristband_attached_at: null, updated_at: new Date().toISOString() },
    { id: "a3", name: "Carlos Lead", email: null, ticket_id: "TT-1003", wristband_id: null, profile_public: false, photo_url: null, bio: null, instagram: null, website: null, notes: null, wristband_attached_at: null, updated_at: new Date().toISOString() },
  ];
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  return async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const parsed = (typeof init?.body === "string" ? JSON.parse(init.body) : {}) as Partial<Attendee> & { email?: string };
    await new Promise((r) => setTimeout(r, 250));
    if (url.endsWith("/auth/v1/otp")) return json({});
    if (url.endsWith("/auth/v1/verify")) return json({ access_token: "dev", refresh_token: "dev", expires_in: 3600, user: { email: parsed.email } });
    if (url.includes("/auth/v1/logout")) return json({});
    // One generated batch (editor → Notifications → Code lists); "ZZZZZZZF" is flagged as foreign.
    if (url.includes("/rest/v1/wristband_codes")) return json(["7K3M9QX2", "ABCDEFGN"].map((id) => ({ id, batch: "Batch 1", base_url: "https://social.example.com", created_at: new Date().toISOString() })));
    if (url.includes("/rest/v1/attendees")) {
      const body: Partial<Attendee> = parsed;
      const idMatch = /id=eq\.([^&]+)/.exec(url);
      const bandMatch = /wristband_id=eq\.([^&]+)/.exec(url);
      if (init?.method === "POST") {
        if (body.wristband_id && rows.some((r) => r.wristband_id === body.wristband_id)) return json({ code: "23505", message: "duplicate key" }, 409);
        const row: Attendee = { id: `a${String(rows.length + 1)}`, name: "", email: null, ticket_id: null, wristband_id: null, profile_public: false, photo_url: null, bio: null, instagram: null, website: null, notes: null, wristband_attached_at: null, updated_at: new Date().toISOString(), ...body };
        rows.push(row);
        return json([row]);
      }
      if (init?.method === "PATCH" && idMatch) {
        const row = rows.find((r) => r.id === decodeURIComponent(idMatch[1] ?? ""));
        if (!row) return json([]);
        if (body.wristband_id && rows.some((r) => r.id !== row.id && r.wristband_id === body.wristband_id)) return json({ code: "23505", message: "duplicate key" }, 409);
        Object.assign(row, body, { updated_at: new Date().toISOString() });
        return json([row]);
      }
      if (init?.method === "DELETE" && idMatch) {
        const index = rows.findIndex((r) => r.id === decodeURIComponent(idMatch[1] ?? ""));
        if (index >= 0) rows.splice(index, 1);
        return new Response(null, { status: 204 });
      }
      if (bandMatch) return json(rows.filter((r) => r.wristband_id === bandMatch[1]));
      return json([...rows].sort((a, b) => a.name.localeCompare(b.name)));
    }
    return json({ message: "not found" }, 404);
  };
}

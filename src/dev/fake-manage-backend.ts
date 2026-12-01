/**
 * @file fake-manage-backend.ts
 * @description In-memory fake of the festival project's Auth + REST endpoints for the
 * dev-only `/dev/manage` harness (DevManagePreview). `fakeManageBackend()` returns a
 * standalone fetch implementation handed to `createOrganizerApi({ fetch })`, so it
 * never patches the global fetch. Any emailed code is accepted. It answers like a
 * schema-15 project: people with desk codes, tickets with pass kinds, teams (one
 * person still without), a Battle-pass band batch ("BATT0001"), one blocked band
 * ("ABCDEFGN", reported lost) and `assign_wristband()`, plus schema 21's team roles (admin,
 * door, score) and points scanner (points per class, special events, once per class or event,
 * one room at a time, a class only within 20 minutes of its start). An Artist and a Quest Dancer
 * ticket (shown as full passes), and one buyer's email on two tickets (Dora and her friend Eli),
 * so door staff may give Eli's ticket to his email (schema 23). Dev-only; never imported by product code.
 */

import type { Attendee, OrganizerRole, PointsAward, PointsEvent, TeamPreset, Ticket, WristbandBlock } from "@/lib/public/organizer-api";
import { generateWristbandId } from "@/lib/public/wristband-id";
import { demoSurveyReport } from "@/dev/fixtures/survey-demo";

export const FAKE_MANAGE_URL = "https://abcdefghijklmnopqrst.supabase.co";

export function fakeManageBackend(options: { role?: OrganizerRole } = {}): typeof fetch {
  const team: { email: string; role: OrganizerRole }[] = [
    { email: "org@fest.test", role: "admin" },
    { email: "door@fest.test", role: "door" },
    { email: "score@fest.test", role: "score" },
    { email: "both@fest.test", role: "door_score" },
  ];
  let classPoints = 10;
  const events: PointsEvent[] = [{ id: "e1", name: "Friday battle", points: 50, repeatable: true }];
  const presets: TeamPreset[] = [
    { id: "p1", name: "Winning a Battle", points: 2 },
    { id: "p2", name: "Choreo 1st", points: 40 },
  ];
  const teamScores = new Map<string, number>([["piroufae", 10], ["spinvokers", 3]]);
  const teamClientRefs = new Set<string>();
  const scored: { attendee: string; place: string; room?: string; reason: string; start?: number; end?: number }[] = [];
  const rows: Attendee[] = [
    { id: "a1", name: "Ana Dancer", email: "ana@example.com", ticket_id: null, wristband_id: generateWristbandId(), profile_public: true, photo_url: null, bio: "Lead & follow", instagram: "ana.dances", website: null, notes: null, wristband_attached_at: new Date().toISOString(), updated_at: new Date().toISOString(), ref: "K7QX3M9", kind: "ticket", user_id: "u1", link_method: "email_auto", checked_in_at: new Date().toISOString(), team: "Piroufae", dance_role: "Role Rotation" },
    { id: "a2", name: "Bea Follower", email: "bea@example.com", ticket_id: null, wristband_id: null, profile_public: true, photo_url: null, bio: null, instagram: null, website: null, notes: "VIP", wristband_attached_at: null, updated_at: new Date().toISOString(), ref: "B3AF0WX", kind: "ticket", user_id: null, link_method: null, checked_in_at: null, team: null, dance_role: "Follower", assigned_email: "bea.friend@example.com" },
    { id: "a4", name: "Dora Artist", email: "dora@example.com", ticket_id: null, wristband_id: null, profile_public: false, photo_url: null, bio: null, instagram: null, website: null, notes: null, wristband_attached_at: null, updated_at: new Date().toISOString(), ref: "D0RA4RT", kind: "ticket", user_id: null, link_method: null, checked_in_at: null, team: null, dance_role: "Follower", assigned_email: null },
    { id: "a5", name: "Eli Quest", email: null, ticket_id: null, wristband_id: null, profile_public: false, photo_url: null, bio: null, instagram: null, website: null, notes: null, wristband_attached_at: null, updated_at: new Date().toISOString(), ref: "E1QVE5T", kind: "ticket", user_id: null, link_method: null, checked_in_at: null, team: null, dance_role: "Leader", assigned_email: null },
    { id: "a3", name: "Carlos Lead", email: null, ticket_id: null, wristband_id: null, profile_public: false, photo_url: null, bio: null, instagram: null, website: null, notes: null, wristband_attached_at: null, updated_at: new Date().toISOString(), ref: "C4RL05D", kind: "guest", user_id: null, link_method: null, checked_in_at: null, team: "Spinvokers", dance_role: "Leader" },
    { id: "a6", name: "Fede Staff", email: "fede@example.com", ticket_id: null, wristband_id: null, profile_public: false, photo_url: null, bio: null, instagram: null, website: null, notes: null, wristband_attached_at: null, updated_at: new Date().toISOString(), ref: "F3DE5TF", kind: "ticket", user_id: null, link_method: null, checked_in_at: null, team: "Eledancer", dance_role: null, assigned_email: null },
  ];
  const ticket = (id: string, attendee_id: string, external_id: string, ticket_type: string, pass_kind: string, status: Ticket["status"] = "valid"): Ticket => ({
    id, attendee_id, source: "tickettailor", external_id, order_ref: null, ticket_type, holder_name: null, holder_email: null, buyer_email: null, match_email: null, status, missing_since: null, email_changed_at: null,
    pass_kind, buyer_name: null, holder_alias: null,
  });
  const tickets: Ticket[] = [
    ticket("t1", "a1", "TT-1001", "Mystery Full Pass", "Full pass"),
    ticket("t3", "a2", "TT-1002", "Full Pass (inc. extra class)", "Full pass"),
    ticket("t4", "a2", "TT-0999", "Day pass", "Day pass", "void"),
    ticket("t5", "a3", "TT-1003", "Battle Pass", "Battle pass"),
    // One buyer, two passes: Dora's own (Artist) and her friend Eli's (Quest Dancer).
    { ...ticket("t6", "a4", "TT-1004", "Artist", "Artist"), buyer_email: "dora@example.com", match_email: "dora@example.com" },
    { ...ticket("t7", "a5", "TT-1005", "Quest Dancer", "Full pass"), buyer_email: "dora@example.com", match_email: "dora@example.com" },
    // A staff member: a full-pass role added by hand (STAFF-<ref>), door reads "Staff · Full pass".
    ticket("t8", "a6", "STAFF-F3DE5TF", "Staff", "Full pass"),
  ];
  const awards: PointsAward[] = [{ id: 1, attendee_id: "a1", points: 5, reason: "Warm-up challenge", created_at: new Date().toISOString() }];
  const blocks: WristbandBlock[] = [{ wristband_id: "ABCDEFGN", reason: "lost", attendee_name: "Dani Old", blocked_at: new Date().toISOString() }];
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  return async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const parsed = (typeof init?.body === "string" ? JSON.parse(init.body) : {}) as Partial<Attendee> & { email?: string };
    await new Promise((r) => setTimeout(r, 250));
    if (url.endsWith("/auth/v1/otp")) return json({});
    if (url.endsWith("/auth/v1/verify")) return json({ access_token: "dev", refresh_token: "dev", expires_in: 3600, user: { email: parsed.email } });
    if (url.includes("/auth/v1/logout")) return json({});
    // Two generated batches (editor → Notifications → Code lists), one per pass kind; "ZZZZZZZF" is flagged as foreign.
    if (url.includes("/rest/v1/wristband_codes")) {
      return json([
        ...["7K3M9QX2", "ABCDEFGN"].map((id) => ({ id, batch: "Full pass bands", base_url: "https://social.example.com", created_at: new Date().toISOString(), pass_kind: "Full pass" })),
        { id: "BATT0001", batch: "Battle bands", base_url: "https://social.example.com", created_at: new Date().toISOString(), pass_kind: "Battle pass" },
      ]);
    }
    if (url.includes("/rest/v1/tickets")) return json(tickets);
    if (url.includes("/rest/v1/rpc/my_organizer_role")) return json(options.role ?? "admin");
    if (url.includes("/rest/v1/rpc/organizer_team")) return json(team);
    if (url.includes("/rest/v1/rpc/set_organizer")) {
      const args = parsed as unknown as { p_email: string; p_role: OrganizerRole };
      const email = args.p_email.trim().toLowerCase();
      const member = team.find((m) => m.email === email);
      if (member?.role === "admin" && args.p_role !== "admin" && team.filter((m) => m.role === "admin").length <= 1) return json({ code: "23514", message: "last_admin" }, 400);
      if (member) member.role = args.p_role;
      else team.push({ email, role: args.p_role });
      return json(null);
    }
    if (url.includes("/rest/v1/rpc/remove_organizer")) {
      const email = (parsed as unknown as { p_email: string }).p_email;
      if (team.find((m) => m.email === email)?.role === "admin" && team.filter((m) => m.role === "admin").length <= 1) return json({ code: "23514", message: "last_admin" }, 400);
      team.splice(team.findIndex((m) => m.email === email), 1);
      return json(null);
    }
    if (url.includes("/rest/v1/rpc/award_points")) {
      const args = parsed as unknown as { p_attendee_id: string; p_points: number; p_reason: string | null };
      awards.push({ id: awards.length + 1, attendee_id: args.p_attendee_id, points: args.p_points, reason: args.p_reason, created_at: new Date().toISOString() });
      return json(awards.filter((a) => a.attendee_id === args.p_attendee_id).reduce((sum, a) => sum + a.points, 0));
    }
    if (url.includes("/rest/v1/points_awards")) {
      const id = /id=eq\.(\d+)/.exec(url)?.[1];
      if (init?.method === "DELETE" && id) awards.splice(awards.findIndex((a) => a.id === Number(id)), 1);
      const after = Number(/id=gt\.(\d+)/.exec(url)?.[1] ?? 0);
      return init?.method === "DELETE" ? new Response(null, { status: 204 }) : json(awards.filter((a) => a.id > after));
    }
    if (url.includes("/rest/v1/wristband_blocks")) return json(blocks);
    if (url.includes("/rest/v1/rpc/score_setup")) return json({ class_points: classPoints, events: options.role === "score" || options.role === "door_score" ? [] : events });
    if (url.includes("/rest/v1/rpc/set_class_points")) {
      classPoints = (parsed as unknown as { p_points: number }).p_points;
      return json(classPoints);
    }
    if (url.includes("/rest/v1/rpc/save_points_event")) {
      const args = parsed as unknown as { p_id: string | null; p_name: string; p_points: number; p_repeatable?: boolean };
      if (events.some((e) => e.name.toLowerCase() === args.p_name.trim().toLowerCase() && e.id !== args.p_id)) return json({ code: "23505", message: "event_exists" }, 409);
      const saved = { id: args.p_id ?? `e${String(events.length + 1)}`, name: args.p_name.trim(), points: args.p_points, repeatable: args.p_repeatable === true };
      events.push(saved);
      return json(saved);
    }
    if (url.includes("/rest/v1/rpc/remove_points_event")) {
      const id = (parsed as unknown as { p_id: string }).p_id;
      if (scored.some((s) => s.place === id)) return json({ code: "23503", message: "event_has_points" }, 409);
      events.splice(events.findIndex((e) => e.id === id), 1);
      return json(null);
    }
    if (url.includes("/rest/v1/rpc/team_points_setup")) {
      return json({ presets, teams: [...teamScores].map(([team_id, points]) => ({ team_id, points })) });
    }
    if (url.includes("/rest/v1/rpc/survey_report")) return json(demoSurveyReport());
    if (url.includes("/rest/v1/rpc/poll_vote_counts")) {
      return json([
        { poll_id: "name-the-wise-one", option_id: "owly", votes: 12 },
        { poll_id: "name-the-wise-one", option_id: "yuki", votes: 7 },
        { poll_id: "name-the-wise-one", option_id: "nightwing", votes: 3 },
        { poll_id: "name-the-racoon", option_id: "rooney-raccooney", votes: 9 },
        { poll_id: "name-the-racoon", option_id: "bandido", votes: 5 },
        { poll_id: "name-the-racoon", option_id: "tofu", votes: 2 },
      ]);
    }
    if (url.includes("/rest/v1/rpc/adjust_team_score")) {
      const args = parsed as unknown as { p_team_id: string; p_points: number; p_reason: string | null; p_client_ref: string | null };
      const teamId = args.p_team_id.trim();
      if (args.p_client_ref && teamClientRefs.has(args.p_client_ref)) return json({ team_id: teamId, points: args.p_points, total: teamScores.get(teamId) ?? 0 });
      if (args.p_client_ref) teamClientRefs.add(args.p_client_ref);
      const total = (teamScores.get(teamId) ?? 0) + args.p_points;
      teamScores.set(teamId, total);
      return json({ team_id: teamId, points: args.p_points, total });
    }
    if (url.includes("/rest/v1/rpc/save_team_preset")) {
      const args = parsed as unknown as { p_id: string | null; p_name: string; p_points: number };
      if (presets.some((p) => p.name.toLowerCase() === args.p_name.trim().toLowerCase() && p.id !== args.p_id)) return json({ code: "23505", message: "preset_exists" }, 409);
      const existing = args.p_id ? presets.find((p) => p.id === args.p_id) : undefined;
      if (existing) {
        existing.name = args.p_name.trim();
        existing.points = args.p_points;
        return json(existing);
      }
      const saved = { id: args.p_id ?? `p${String(presets.length + 1)}`, name: args.p_name.trim(), points: args.p_points };
      presets.push(saved);
      return json(saved);
    }
    if (url.includes("/rest/v1/rpc/remove_team_preset")) {
      const id = (parsed as unknown as { p_id: string }).p_id;
      presets.splice(presets.findIndex((p) => p.id === id), 1);
      return json(null);
    }
    if (url.includes("/rest/v1/rpc/score_class") || url.includes("/rest/v1/rpc/score_event")) {
      const args = parsed as unknown as { p_code: string; p_session_ref?: string; p_room?: string; p_title?: string; p_start?: string; p_end?: string; p_event_id?: string; p_scanned_at?: string };
      const code = args.p_code.toUpperCase();
      const person = rows.find((r) => r.wristband_id === code || r.ref === code);
      if (!person) return json({ status: blocks.some((b) => b.wristband_id === code) ? "blocked" : "unknown" });
      const total = () => awards.filter((a) => a.attendee_id === person.id).reduce((sum, a) => sum + a.points, 0);
      const answer = (status: string, points: number, extra: object = {}) => json({ status, name: person.name, team: person.team ?? null, points, total: total(), ...extra });
      const place = args.p_session_ref ?? args.p_event_id ?? "";
      const event = events.find((e) => e.id === args.p_event_id);
      // A repeatable event (a battle, schema 28) scores every scan; everything else once per place.
      if (!event?.repeatable && scored.some((s) => s.attendee === person.id && s.place === place)) return answer("already", 0);
      const start = args.p_start ? Date.parse(args.p_start) : undefined;
      // Schema 22: a class only within 20 minutes of its start.
      const at = Math.min(args.p_scanned_at ? Date.parse(args.p_scanned_at) : Date.now(), Date.now());
      if (start !== undefined && Math.abs(at - start) > 20 * 60_000) return answer("closed", 0);
      const end = args.p_end ? Date.parse(args.p_end) : undefined;
      if (start !== undefined && end !== undefined) {
        const busy = scored.find((s) => s.attendee === person.id && s.start !== undefined && s.end !== undefined && s.start < end && s.end > start);
        if (busy) return answer("busy", 0, { room: busy.room, reason: busy.reason });
      }
      const points = event ? event.points : classPoints;
      const reason = event ? event.name : `${args.p_room ?? ""} · ${args.p_title ?? ""}`;
      scored.push({ attendee: person.id, place, room: args.p_room, reason, start, end });
      awards.push({ id: awards.length + 1, attendee_id: person.id, points, reason, created_at: new Date().toISOString() });
      return answer("scored", points);
    }
    if (url.includes("/rest/v1/rpc/organizer_unlink_account")) {
      const row = rows.find((r) => r.id === (parsed as unknown as { p_attendee_id: string }).p_attendee_id);
      if (!row) return json({ code: "22023", message: "attendee_gone" }, 400);
      Object.assign(row, { user_id: null, updated_at: new Date().toISOString() });
      return json(row);
    }
    if (url.includes("/rest/v1/rpc/organizer_set_assigned_email")) {
      const args = parsed as unknown as { p_attendee_id: string; p_email: string };
      const row = rows.find((r) => r.id === args.p_attendee_id);
      if (!row) return json({ code: "22023", message: "attendee_gone" }, 400);
      if (options.role === "score") return json({ code: "42501", message: "organizers only" }, 403);
      // Door: a person without an app account whose ticket email is on another ticket too (schema 23).
      if (options.role === "door" || options.role === "door_score") {
        if (row.user_id) return json({ code: "42501", message: "already_linked" }, 403);
        const own = tickets.filter((t) => t.attendee_id === row.id && t.status === "valid" && t.match_email);
        if (!own.some((t) => tickets.some((o) => o.id !== t.id && o.status === "valid" && o.match_email === t.match_email))) return json({ code: "42501", message: "ticket_not_shared" }, 403);
      }
      Object.assign(row, { assigned_email: args.p_email.trim().toLowerCase() || null, updated_at: new Date().toISOString() });
      return json(row);
    }
    if (url.includes("/rest/v1/rpc/assign_wristband")) {
      const args = parsed as unknown as { p_attendee_id: string; p_wristband_id: string; p_replace_reason: string | null; p_move: boolean };
      const row = rows.find((r) => r.id === args.p_attendee_id);
      if (!row) return json({ code: "22023", message: "attendee_gone" }, 400);
      const block = blocks.find((b) => b.wristband_id === args.p_wristband_id);
      if (block) return json({ code: "23514", message: "wristband_blocked", details: block.reason }, 400);
      const holder = rows.find((r) => r.wristband_id === args.p_wristband_id && r.id !== row.id);
      if (holder && !args.p_move) return json({ code: "23505", message: "wristband_taken", details: holder.name }, 409);
      if (holder) holder.wristband_id = null;
      if (row.wristband_id && (args.p_replace_reason === "lost" || args.p_replace_reason === "damaged")) {
        blocks.push({ wristband_id: row.wristband_id, reason: args.p_replace_reason, attendee_name: row.name, blocked_at: new Date().toISOString() });
      }
      const now = new Date().toISOString();
      Object.assign(row, { wristband_id: args.p_wristband_id, wristband_attached_at: now, checked_in_at: row.checked_in_at ?? now, updated_at: now });
      return json(row);
    }
    if (url.includes("/rest/v1/attendees")) {
      const body: Partial<Attendee> = parsed;
      const idMatch = /id=eq\.([^&]+)/.exec(url);
      const bandMatch = /wristband_id=eq\.([^&]+)/.exec(url);
      if (init?.method === "POST") {
        if (body.wristband_id && rows.some((r) => r.wristband_id === body.wristband_id)) return json({ code: "23505", message: "duplicate key" }, 409);
        const row: Attendee = { id: `a${String(rows.length + 1)}`, name: "", email: null, ticket_id: null, wristband_id: null, profile_public: false, photo_url: null, bio: null, instagram: null, website: null, notes: null, wristband_attached_at: null, updated_at: new Date().toISOString(), ref: `N${String(rows.length + 1).padStart(6, "0")}`, kind: "manual", user_id: null, link_method: null, checked_in_at: body.wristband_id ? new Date().toISOString() : null, ...body };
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
      const since = /updated_at=gte\.([^&]+)/.exec(url)?.[1];
      if (since) return json(rows.filter((r) => r.updated_at >= new Date(decodeURIComponent(since)).toISOString()));
      return json([...rows].sort((a, b) => a.name.localeCompare(b.name)));
    }
    return json({ message: "not found" }, 404);
  };
}

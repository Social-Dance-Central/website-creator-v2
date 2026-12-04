import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: () => ({ auth: { getSession: () => Promise.resolve({ data: { session: { access_token: "tok" } } }) } }),
}));

import { FREE_PASS_CSV_TEMPLATE, freePassRole, freePassesFromCsv, giveFreePasses } from "../ticket-free-passes";

const passes = [{ id: "pass-full01", name: "Full pass" }, { id: "pass-party1", name: "Party pass" }];

describe("free passes from a CSV", () => {
  it("reads name, email, role and pass in any order, English or Spanish headers", () => {
    const rows = freePassesFromCsv("Correo;Nombre;Pase;Rol\nana@fest.test;Ana Artist;full PASS;leader\n;;;\nbo@fest.test;Bo;pass-party1;Role Rotation\n", passes);
    expect(rows).toEqual([
      { name: "Ana Artist", email: "ana@fest.test", role: "Leader", pass: "pass-full01", problems: [] },
      { name: "Bo", email: "bo@fest.test", role: "RoleRotation", pass: "pass-party1", problems: [] },
    ]);
  });

  it("marks what is wrong on each row, and names a missing column", () => {
    const rows = freePassesFromCsv("name,email,role,pass\n,nope,Both,VIP\n", passes);
    expect(rows[0]?.problems).toEqual(["name", "email", "role", "pass"]);
    expect(() => freePassesFromCsv("name,email\nAna,a@b.co\n", passes)).toThrow(/role, pass/);
  });

  it("ships a template the reader accepts", () => {
    expect(freePassesFromCsv(FREE_PASS_CSV_TEMPLATE, passes)).toEqual([
      { name: "Ana Example", email: "ana@example.com", role: "Leader", pass: "pass-full01", problems: [] },
    ]);
    expect(freePassRole("follower")).toBe("Follower");
    expect(freePassRole("both")).toBe("");
  });
});

describe("giving free passes", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it("sends a long list in batches of 25, reporting progress, one result per person", async () => {
    const bodies: { people: unknown[] }[] = [];
    vi.stubGlobal("fetch", vi.fn((_url: string, init?: RequestInit) => {
      const body = JSON.parse(typeof init?.body === "string" ? init.body : "{}") as { people: unknown[] };
      bodies.push(body);
      return Promise.resolve(new Response(JSON.stringify({ results: body.people.map((_, i) => ({ ok: true, number: `N${String(i)}`, emailed: true })) }), { status: 200 }));
    }));
    const people = Array.from({ length: 60 }, (_, i) => ({ pass: "pass-full01", name: ` P${String(i)} `, email: `p${String(i)}@fest.test`, role: "Leader" as const }));
    const progress: number[] = [];
    const results = await giveFreePasses("page-1", { language: "es" }, { id: "s1", content: {} }, people, (done) => { progress.push(done); });
    expect(bodies.map((b) => b.people.length)).toEqual([25, 25, 10]);
    expect(bodies[0]?.people[0]).toEqual({ pass: "pass-full01", name: "P0", email: "p0@fest.test", role: "Leader" });
    expect(progress).toEqual([25, 50, 60]);
    expect(results).toHaveLength(60);
  });

  it("throws the server's message when a batch fails", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(JSON.stringify({ error: "This site has no ticket database yet" }), { status: 404 }))));
    await expect(giveFreePasses("page-1", {}, { id: "s1", content: {} }, [{ pass: "pass-full01", name: "A", email: "a@b.co", role: "Leader" }]))
      .rejects.toThrow("This site has no ticket database yet");
  });
});

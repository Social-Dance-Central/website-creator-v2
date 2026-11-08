import { describe, expect, it, vi } from "vitest";
import { PassApiError, createPassApi, formatRef } from "../attendee-pass";

describe("attendee-pass", () => {
  it("calls the project's functions as the account and reads the answer", async () => {
    const request = vi.fn(async () => ({ status: 200, body: { pass: { attendee_id: "p1", ref: "K7QX3M9", name: "Maria", tickets: null }, candidates: [], new_link: true } }));
    const api = createPassApi(request);
    expect(await api.load()).toEqual({ pass: { attendee_id: "p1", ref: "K7QX3M9", name: "Maria", tickets: [] }, candidates: [], newLink: true });
    await api.choose("p2");
    expect(request.mock.calls).toEqual([
      ["/rest/v1/rpc/my_festival_pass", { method: "POST", body: "{}" }],
      ["/rest/v1/rpc/choose_my_ticket", { method: "POST", body: '{"p_attendee_id":"p2"}' }],
    ]);
  });

  it("answers null on a project before schema 14 and throws on other failures", async () => {
    expect(await createPassApi(async () => ({ status: 404, body: { code: "PGRST202" } })).load()).toBeNull();
    await expect(createPassApi(async () => ({ status: 403, body: {} })).load()).rejects.toBeInstanceOf(PassApiError);
    expect(await createPassApi(async () => ({ status: 200, body: "junk" })).load()).toEqual({ pass: null, candidates: [], newLink: false });
  });

  it("lists and gives friends' tickets (schema 18), null on an older project", async () => {
    const friend = { attendee_id: "p2", name: "Alex", ticket_types: null, email: undefined, in_app: "yes" };
    const request = vi.fn(async () => ({ status: 200, body: [friend] }));
    const api = createPassApi(request);
    expect(await api.friends()).toEqual([{ attendee_id: "p2", name: "Alex", ticket_types: [], email: null, in_app: false }]);
    await api.setFriendEmail("p2", "  alex@fest.test ");
    expect(request.mock.calls).toEqual([
      ["/rest/v1/rpc/my_friend_tickets", { method: "POST", body: "{}" }],
      ["/rest/v1/rpc/set_friend_ticket_email", { method: "POST", body: '{"p_attendee_id":"p2","p_email":"alex@fest.test"}' }],
    ]);
    expect(await createPassApi(async () => ({ status: 404, body: {} })).friends()).toBeNull();
    expect(await createPassApi(async () => ({ status: 200, body: "junk" })).friends()).toEqual([]);
    await expect(createPassApi(async () => ({ status: 400, body: { message: "own_email" } })).setFriendEmail("p2", "me@fest.test")).rejects.toMatchObject({ reason: "own_email" });
  });

  it("formats the desk code for reading out", () => {
    expect(formatRef("K7QX3M9")).toBe("K7Q-X3M9");
    expect(formatRef("SHORT")).toBe("SHORT");
  });
});

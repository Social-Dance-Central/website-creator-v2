import { describe, expect, it } from "vitest";
import type { Attendee, Ticket } from "@/lib/public/organizer-api";
import { allPassKinds, attendeesCsv, computeManageStats, danceRoleBucket, passesAttendeeFilters, personTicketCategory, TEAM_FILTER_NONE, type AttendeeFilters, type TicketsByAttendee } from "../manage-ui";

function attendee(over: Partial<Attendee> = {}): Attendee {
  return {
    id: "a1", name: "Person", email: null, ticket_id: null, wristband_id: null, profile_public: false,
    photo_url: null, bio: null, instagram: null, website: null, notes: null, wristband_attached_at: null,
    updated_at: "2026-11-16T00:00:00Z", ref: "ABCDEF1", kind: "ticket", user_id: null, checked_in_at: null,
    team: null, dance_role: null, ...over,
  };
}

function ticket(over: Partial<Ticket> = {}): Ticket {
  return {
    id: "t1", attendee_id: "a1", source: "manual", external_id: "X1", order_ref: null, ticket_type: "Full Pass",
    holder_name: null, holder_email: null, buyer_email: null, match_email: null, status: "valid",
    missing_since: null, email_changed_at: null, pass_kind: "Full pass", buyer_name: null, holder_alias: null, ...over,
  };
}

describe("danceRoleBucket", () => {
  it("buckets the free-text spellings people enter", () => {
    expect(danceRoleBucket("Leader")).toBe("leader");
    expect(danceRoleBucket("Follower")).toBe("follower");
    expect(danceRoleBucket("Role Rotation")).toBe("rotation");
    expect(danceRoleBucket("Rolerotation")).toBe("rotation");
    expect(danceRoleBucket("Switch")).toBe("rotation");
    expect(danceRoleBucket("Something else")).toBe("other");
  });

  it("is null when unset", () => {
    expect(danceRoleBucket(null)).toBeNull();
    expect(danceRoleBucket("")).toBeNull();
    expect(danceRoleBucket("   ")).toBeNull();
  });
});

describe("personTicketCategory", () => {
  it("prefers Artist, then Quest Dancer, then Staff, over a plain participant", () => {
    expect(personTicketCategory([ticket({ ticket_type: "Artist" })])).toBe("artist");
    expect(personTicketCategory([ticket({ ticket_type: "Quest Dancer" })])).toBe("quest");
    expect(personTicketCategory([ticket({ ticket_type: "Staff", pass_kind: "Full pass" })])).toBe("staff");
    expect(personTicketCategory([ticket({ ticket_type: "Mystery Full Pass" })])).toBe("participant");
    // Artist wins when a person holds more than one ticket.
    expect(personTicketCategory([ticket({ ticket_type: "Full Pass" }), ticket({ id: "t2", ticket_type: "Artist" })])).toBe("artist");
  });

  it("ignores void tickets and reports nobody with a valid one as none", () => {
    expect(personTicketCategory([ticket({ status: "void", ticket_type: "Artist" })])).toBe("none");
    expect(personTicketCategory([])).toBe("none");
  });
});

describe("computeManageStats", () => {
  it("counts roles, pass categories, houses, pass kinds, linked accounts, check-ins and public profiles", () => {
    const attendees: Attendee[] = [
      attendee({ id: "a1", dance_role: "Leader", team: "Eledancers", user_id: "u1", checked_in_at: "2026-11-16T10:00:00Z", profile_public: true }),
      attendee({ id: "a2", dance_role: "Follower", team: "Eledancers", profile_public: true }),
      attendee({ id: "a3", dance_role: "Role Rotation", team: "Spinvokers", checked_in_at: "2026-11-16T11:00:00Z" }),
      attendee({ id: "a4", dance_role: null, team: null }),
    ];
    const tickets: TicketsByAttendee = new Map([
      ["a1", [ticket({ attendee_id: "a1", ticket_type: "Full Pass", pass_kind: "Full pass" })]],
      ["a2", [ticket({ attendee_id: "a2", ticket_type: "Battle Pass", pass_kind: "Battle pass" })]],
      ["a3", [ticket({ attendee_id: "a3", ticket_type: "Quest Dancer", pass_kind: "Full pass" })]],
      // a4 has no ticket.
    ]);

    const stats = computeManageStats(attendees, tickets);
    expect(stats.total).toBe(4);
    expect(stats.roles).toEqual({ rotation: 1, leader: 1, follower: 1, other: 0, unset: 1 });
    expect(stats.categories).toEqual({ participant: 2, artist: 0, quest: 1, staff: 0, none: 1 });
    // a2 holds a Battle pass; a1 Full; a3 (Quest Dancer) counts as a Full pass.
    expect(stats.passKinds).toEqual([{ name: "Full pass", count: 2 }, { name: "Battle pass", count: 1 }]);
    // Whole roster: houses ranked, ties by name; a4 has none.
    expect(stats.housesByCategory.all).toEqual({ houses: [{ name: "Eledancers", count: 2 }, { name: "Spinvokers", count: 1 }], noHouse: 1 });
    // Per-category splits.
    expect(stats.housesByCategory.participant).toEqual({ houses: [{ name: "Eledancers", count: 2 }], noHouse: 0 });
    expect(stats.housesByCategory.quest).toEqual({ houses: [{ name: "Spinvokers", count: 1 }], noHouse: 0 });
    expect(stats.housesByCategory.artist).toEqual({ houses: [], noHouse: 0 });
    expect(stats.linked).toBe(1);
    expect(stats.checkedIn).toBe(2);
    expect(stats.profilePublic).toBe(2);
    // a1 is linked (has email); a2/a3 have no email; a4 has no ticket — 3 need an email.
    expect(stats.noEmail).toBe(3);
  });

  it("counts a Staff full-pass role in the staff category and its own house split", () => {
    const attendees: Attendee[] = [attendee({ id: "s1", team: "Spinvokers" })];
    const tickets: TicketsByAttendee = new Map([
      ["s1", [ticket({ attendee_id: "s1", ticket_type: "Staff", pass_kind: "Full pass" })]],
    ]);
    const stats = computeManageStats(attendees, tickets);
    expect(stats.categories).toEqual({ participant: 0, artist: 0, quest: 0, staff: 1, none: 0 });
    // A Staff ticket counts as a Full pass (fullPassRoleOf).
    expect(stats.passKinds).toEqual([{ name: "Full pass", count: 1 }]);
    expect(stats.housesByCategory.staff).toEqual({ houses: [{ name: "Spinvokers", count: 1 }], noHouse: 0 });
  });

  it("counts a friend on a group order (only the buyer's email, no holder email) as needing an email", () => {
    const attendees: Attendee[] = [
      attendee({ id: "buyer", email: null }),
      attendee({ id: "friend", email: null }),
    ];
    const tickets: TicketsByAttendee = new Map([
      // Buyer's own ticket carries their holder email; the friend's carries only the buyer's email.
      ["buyer", [ticket({ attendee_id: "buyer", holder_email: "buyer@x.test", buyer_email: "buyer@x.test", match_email: "buyer@x.test" })]],
      ["friend", [ticket({ attendee_id: "friend", holder_email: null, buyer_email: "buyer@x.test", match_email: "buyer@x.test" })]],
    ]);
    const stats = computeManageStats(attendees, tickets);
    // The buyer has their own email; the friend does not.
    expect(stats.noEmail).toBe(1);
  });

  it("is all zeros for an empty roster", () => {
    const stats = computeManageStats([], new Map());
    expect(stats).toEqual({
      total: 0,
      roles: { rotation: 0, leader: 0, follower: 0, other: 0, unset: 0 },
      linked: 0, checkedIn: 0, profilePublic: 0, noEmail: 0,
      categories: { artist: 0, quest: 0, staff: 0, participant: 0, none: 0 },
      housesByCategory: {
        all: { houses: [], noHouse: 0 },
        artist: { houses: [], noHouse: 0 },
        quest: { houses: [], noHouse: 0 },
        staff: { houses: [], noHouse: 0 },
        participant: { houses: [], noHouse: 0 },
      },
      passKinds: [],
    });
  });
});

describe("allPassKinds", () => {
  it("lists the distinct valid pass kinds, most tickets first, merging case", () => {
    const tickets = [
      ticket({ pass_kind: "Full pass" }),
      ticket({ pass_kind: "full pass" }),
      ticket({ pass_kind: "Battle pass" }),
      ticket({ status: "void", pass_kind: "Weekend pass" }),
      ticket({ ticket_type: "Artist", pass_kind: "VIP" }), // Artist/Quest/Staff count as a Full pass.
    ];
    expect(allPassKinds(tickets)).toEqual(["Full pass", "Battle pass"]);
    expect(allPassKinds([])).toEqual([]);
  });
});

describe("passesAttendeeFilters", () => {
  const all: AttendeeFilters = { role: "all", team: "all", category: "all", kind: "all" };
  const leader = attendee({ dance_role: "Leader", team: "Eledancers" });
  const leaderTickets = [ticket({ ticket_type: "Artist", pass_kind: "Full pass" })];

  it("never excludes when every dimension is 'all'", () => {
    expect(passesAttendeeFilters(leader, leaderTickets, all)).toBe(true);
    expect(passesAttendeeFilters(attendee(), [], all)).toBe(true);
  });

  it("filters by dance-role bucket, with 'unset' for no role", () => {
    expect(passesAttendeeFilters(leader, leaderTickets, { ...all, role: "leader" })).toBe(true);
    expect(passesAttendeeFilters(leader, leaderTickets, { ...all, role: "follower" })).toBe(false);
    expect(passesAttendeeFilters(attendee({ dance_role: null }), [], { ...all, role: "unset" })).toBe(true);
    expect(passesAttendeeFilters(leader, leaderTickets, { ...all, role: "unset" })).toBe(false);
  });

  it("filters by house name and the no-house sentinel, ignoring whitespace", () => {
    expect(passesAttendeeFilters(leader, leaderTickets, { ...all, team: "Eledancers" })).toBe(true);
    expect(passesAttendeeFilters(leader, leaderTickets, { ...all, team: "Spinvokers" })).toBe(false);
    expect(passesAttendeeFilters(attendee({ team: null }), [], { ...all, team: TEAM_FILTER_NONE })).toBe(true);
    expect(passesAttendeeFilters(attendee({ team: "  " }), [], { ...all, team: TEAM_FILTER_NONE })).toBe(true);
    expect(passesAttendeeFilters(leader, leaderTickets, { ...all, team: TEAM_FILTER_NONE })).toBe(false);
  });

  it("filters by pass category and by pass kind (case-insensitive)", () => {
    expect(passesAttendeeFilters(leader, leaderTickets, { ...all, category: "artist" })).toBe(true);
    expect(passesAttendeeFilters(leader, leaderTickets, { ...all, category: "participant" })).toBe(false);
    expect(passesAttendeeFilters(attendee(), [], { ...all, category: "none" })).toBe(true);
    expect(passesAttendeeFilters(leader, leaderTickets, { ...all, kind: "full pass" })).toBe(true);
    expect(passesAttendeeFilters(leader, leaderTickets, { ...all, kind: "Battle pass" })).toBe(false);
  });

  it("requires every active dimension to match (AND)", () => {
    expect(passesAttendeeFilters(leader, leaderTickets, { role: "leader", team: "Eledancers", category: "artist", kind: "Full pass" })).toBe(true);
    expect(passesAttendeeFilters(leader, leaderTickets, { role: "leader", team: "Spinvokers", category: "artist", kind: "Full pass" })).toBe(false);
  });
});

describe("attendeesCsv", () => {
  it("writes one row per person with house, passes and wristband, quoting and neutralising formulas", () => {
    const people = [
      attendee({ id: "a1", name: "Ana, \"Ani\"", email: "ana@example.test", team: "Eledancers", dance_role: "Leader", wristband_id: "W1" }),
      attendee({ id: "a2", name: "=SUM(A1)", ref: "ZZZZZZ9" }),
    ];
    const tickets: TicketsByAttendee = new Map([["a1", [ticket(), ticket({ id: "t2", external_id: "X2", status: "void" })]]]);
    const csv = attendeesCsv(people, tickets);
    expect(csv.startsWith("﻿Name,Code,Email,House")).toBe(true);
    const lines = csv.trim().split("\r\n");
    expect(lines).toHaveLength(3);
    expect(lines[1]).toBe('"Ana, ""Ani""",ABCDEF1,ana@example.test,Eledancers,Leader,Full pass,X1,W1,,ticket');
    expect(lines[2]).toBe("'=SUM(A1),ZZZZZZ9,,,,,,,,ticket");
  });
});

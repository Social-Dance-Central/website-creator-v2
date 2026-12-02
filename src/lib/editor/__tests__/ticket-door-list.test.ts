import { describe, expect, it } from "vitest";
import { doorListCsv, doorListFileName, doorListPrintHtml, type DoorListTicket } from "../ticket-door-list";

const base: DoorListTicket = {
  number: "K7QX3M9AB2", holderName: "Bea Buyer", holderEmail: null, passName: "Full pass", passKind: "Full", role: "Follower",
  status: "valid", checkedInAt: null, buyerName: "Bea Buyer", buyerEmail: "bea@fest.test", boughtAt: Date.UTC(2026, 11, 2, 18, 24),
};
const tickets: DoorListTicket[] = [
  base,
  { ...base, number: "AAAAA11111", holderName: "=HYPERLINK(\"x\")", role: "Leader", holderEmail: "eve@fest.test" },
  { ...base, number: "BBBBB22222", holderName: "Álvaro <b>", passName: "Party pass", passKind: null, role: "RoleRotation", checkedInAt: Date.UTC(2026, 11, 3, 21, 0) },
  { ...base, number: "CCCCC33333", holderName: "Refunded Rita", status: "void" },
];

describe("door list CSV", () => {
  it("has a BOM, a header and every ticket (refunded ones as void), formula-safe", () => {
    const csv = doorListCsv(tickets);
    expect(csv.startsWith("﻿Ticket,Name,Pass,Pass type,Role,Holder email,Buyer,Buyer email,Status,Checked in,Bought\r\n")).toBe(true);
    const lines = csv.trim().split("\r\n");
    expect(lines).toHaveLength(5);
    expect(lines[1]).toMatch(/^K7QX3-M9AB2,Bea Buyer,Full pass,Full,Follower,,Bea Buyer,bea@fest.test,valid,,2026-12-02 \d\d:24$/);
    expect(lines[2]).toContain(`"'=HYPERLINK(""x"")"`);
    expect(lines[4]).toContain(",void,");
  });
});

describe("door list print sheet", () => {
  it("lists valid tickets by pass and name with totals per role, escaped, refunds left out", () => {
    const html = doorListPrintHtml(tickets, { title: "Bachata <Fest>", generatedAt: new Date(Date.UTC(2026, 11, 2, 20, 0)) });
    expect(html).toContain("<h1>Bachata &lt;Fest&gt;</h1>");
    expect(html).toContain("3 tickets");
    expect(html).toContain("Álvaro &lt;b&gt;");
    expect(html).not.toContain("Álvaro <b>");
    expect(html).not.toContain("Refunded Rita");
    expect(html.indexOf("<h2>Full pass")).toBeLessThan(html.indexOf("<h2>Party pass"));
    expect(html).toMatch(/(Follower 1 · Leader 1|Leader 1 · Follower 1)/);
    expect(html).toContain("K7QX3-M9AB2");
    expect(html).toContain(">✓<");
    expect(html).toContain("window.print()");
  });

  it("says so when nothing is sold yet", () => {
    expect(doorListPrintHtml([], { title: "Fest" })).toContain("No tickets sold yet.");
  });

  it("names the file after the event and the day", () => {
    expect(doorListFileName("Bachata Fest 2027", "csv", new Date(2026, 11, 2, 10))).toBe("door-list-bachata-fest-2027-2026-12-02.csv");
  });
});

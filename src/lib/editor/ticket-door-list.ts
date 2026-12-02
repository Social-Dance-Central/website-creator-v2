/**
 * @file ticket-door-list.ts
 * @description The Ticket store section's door list (owner 2026-12-02): every ticket the section
 * sold, read by the editor's server from the site's own database (POST /api/v1/tickets/door-list,
 * a read-only token per read), exported as
 *  - CSV: every ticket incl. refunded ones (Status = void), one row each, for spreadsheets
 *    (UTF-8 with BOM so Excel reads accents; cells through `csvCell`, formula-safe);
 *  - a printable A4 sheet (save as PDF from the print dialog): valid tickets only, grouped by
 *    pass and sorted by name, with a tick box per ticket and totals per pass and dance role.
 * Holder names and emails are personal data: nothing is stored by the editor; the file is the
 * organizer's. Everything put into the HTML is escaped.
 */
import { escapeHtml } from "@shared/html-escape";
import { getSupabaseClient } from "@/lib/supabase/client";
import { csvCell } from "@/lib/public/csv";
import { formatTicketNumber } from "@/lib/public/ticket-store";
import { slugifyAscii } from "@/lib/slug";

export interface DoorListTicket {
  number: string;
  holderName: string;
  holderEmail: string | null;
  passName: string;
  passKind: string | null;
  role: string | null;
  status: "valid" | "void";
  checkedInAt: number | null;
  buyerName: string | null;
  buyerEmail: string;
  boughtAt: number;
}

/** The section's door list from the site's ticket database (anyone allowed to edit the page). */
export async function fetchDoorList(pageId: string, sectionId: string): Promise<DoorListTicket[]> {
  const { data } = await getSupabaseClient().auth.getSession();
  const token = data.session?.access_token;
  const res = await fetch("/api/v1/tickets/door-list", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ pageId, sectionId }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) {
    const error = await res.json().catch(() => ({})) as { error?: string };
    throw new Error(error.error || `The door list could not be read (${String(res.status)})`);
  }
  const json = await res.json() as { tickets?: DoorListTicket[] };
  return Array.isArray(json.tickets) ? json.tickets : [];
}

/** "2026-12-02 19:24" in the organizer's own time zone (the browser's), or "". */
function when(ms: number | null): string {
  if (!ms) return "";
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${String(d.getFullYear())}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const CSV_HEADER = ["Ticket", "Name", "Pass", "Pass type", "Role", "Holder email", "Buyer", "Buyer email", "Status", "Checked in", "Bought"];

/** Every ticket (refunded ones too, Status = void) as CSV for a spreadsheet. */
export function doorListCsv(tickets: readonly DoorListTicket[]): string {
  const rows = tickets.map((t) => [
    formatTicketNumber(t.number),
    t.holderName,
    t.passName,
    t.passKind ?? "",
    t.role ?? "",
    t.holderEmail ?? "",
    t.buyerName ?? "",
    t.buyerEmail,
    t.status,
    when(t.checkedInAt),
    when(t.boughtAt),
  ].map(csvCell).join(","));
  return "﻿" + [CSV_HEADER.join(","), ...rows].join("\r\n") + "\r\n";
}

/** Valid tickets grouped by pass (passes A→Z, holders by name). */
function byPass(tickets: readonly DoorListTicket[]): [string, DoorListTicket[]][] {
  const groups = new Map<string, DoorListTicket[]>();
  for (const t of tickets) {
    if (t.status !== "valid") continue;
    const list = groups.get(t.passName) ?? [];
    list.push(t);
    groups.set(t.passName, list);
  }
  const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });
  return [...groups.entries()]
    .sort(([a], [b]) => collator.compare(a, b))
    .map(([pass, list]) => [pass, [...list].sort((a, b) => collator.compare(a.holderName, b.holderName))]);
}

function roleCounts(tickets: readonly DoorListTicket[]): string {
  const counts = new Map<string, number>();
  for (const t of tickets) counts.set(t.role || "—", (counts.get(t.role || "—") ?? 0) + 1);
  return [...counts.entries()].map(([role, n]) => `${escapeHtml(role)} ${String(n)}`).join(" · ");
}

/**
 * The A4 door list: valid tickets per pass, a tick box, name, role, ticket number and the
 * holder's email; totals per pass and role on top. Opens the print dialog on load ("Save as
 * PDF" there makes the PDF); a button prints again.
 */
export function doorListPrintHtml(tickets: readonly DoorListTicket[], options: { title: string; generatedAt?: Date }): string {
  const groups = byPass(tickets);
  const valid = groups.reduce((n, [, list]) => n + list.length, 0);
  const title = escapeHtml(options.title || "Door list");
  const generated = when((options.generatedAt ?? new Date()).getTime());
  const summary = groups.map(([pass, list]) =>
    `<li><strong>${escapeHtml(pass)}</strong>: ${String(list.length)} <span class="muted">(${roleCounts(list)})</span></li>`).join("");
  const sections = groups.map(([pass, list]) => `
<section>
  <h2>${escapeHtml(pass)} <span class="count">${String(list.length)}</span></h2>
  <table>
    <colgroup><col style="width:28px"><col style="width:34%"><col style="width:16%"><col style="width:17%"><col></colgroup>
    <thead><tr><th class="tick"></th><th>Name</th><th>Role</th><th>Ticket</th><th>Email</th></tr></thead>
    <tbody>
${list.map((t) => `      <tr><td class="tick"><span class="box">${t.checkedInAt ? "✓" : ""}</span></td><td class="name">${escapeHtml(t.holderName)}</td><td>${escapeHtml(t.role ?? "")}</td><td class="mono">${escapeHtml(formatTicketNumber(t.number))}</td><td class="email">${escapeHtml(t.holderEmail ?? t.buyerEmail)}</td></tr>`).join("\n")}
    </tbody>
  </table>
</section>`).join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${title} · door list</title>
<style>
  @page { size: A4; margin: 14mm 12mm; }
  body { font: 11pt/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #111; margin: 24px; }
  header { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; border-bottom: 2px solid #111; padding-bottom: 6px; }
  h1 { font-size: 18pt; margin: 0; }
  .muted { color: #555; font-weight: normal; }
  ul.summary { list-style: none; padding: 0; margin: 10px 0 4px; display: flex; flex-wrap: wrap; gap: 4px 18px; }
  h2 { font-size: 13pt; margin: 18px 0 6px; break-after: avoid; }
  .count { font-weight: normal; color: #555; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  th { text-align: left; font-size: 9pt; text-transform: uppercase; letter-spacing: .04em; color: #555; border-bottom: 1px solid #999; padding: 4px 6px; }
  td { border-bottom: 1px solid #ddd; padding: 5px 6px; vertical-align: middle; }
  tr { break-inside: avoid; }
  td.tick, th.tick { width: 22px; }
  .box { display: inline-block; width: 14px; height: 14px; border: 1.5px solid #111; border-radius: 3px; text-align: center; line-height: 14px; font-size: 11px; }
  td.name { font-weight: 600; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 9.5pt; white-space: nowrap; }
  td.email { font-size: 9pt; color: #333; word-break: break-all; }
  .actions { margin: 12px 0; }
  .actions button { font: inherit; padding: 6px 14px; border-radius: 6px; border: 1px solid #111; background: #111; color: #fff; cursor: pointer; }
  .empty { margin-top: 24px; color: #555; }
  @media print { body { margin: 0; } .actions { display: none; } }
</style>
</head>
<body>
<header><h1>${title}</h1><span class="muted">Door list · ${String(valid)} ticket${valid === 1 ? "" : "s"} · ${escapeHtml(generated)}</span></header>
<div class="actions"><button type="button" onclick="window.print()">Print / Save as PDF</button></div>
${groups.length ? `<ul class="summary">${summary}</ul>\n${sections}` : `<p class="empty">No tickets sold yet.</p>`}
<script>window.addEventListener("load", function () { setTimeout(function () { window.print(); }, 300); });</script>
</body>
</html>
`;
}

/** "door-list-<event>-<yyyy-mm-dd>.<ext>". */
export function doorListFileName(title: string, ext: "csv" | "html", date = new Date()): string {
  const day = when(date.getTime()).slice(0, 10);
  return `door-list-${slugifyAscii(title, "tickets").slice(0, 40)}-${day}.${ext}`;
}

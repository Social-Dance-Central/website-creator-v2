/**
 * @file ticket-free-passes.ts
 * @description The editor's side of a Ticket store section's Free passes (owner 2026-12-03) and
 * passes paid in cash (owner 2026-12-09: they take a seat like a web sale): read a CSV (name,
 * email, role, pass, optional paid) into rows to check, give them in batches of 25 (one
 * request each, so a long list never times out), list the given passes and cancel one.
 * Pure helpers (CSV → rows) + the calls to /api/v1/tickets/free-passes{,/list,/void}.
 */
import { TICKET_DANCE_ROLES, parsePriceToCents } from "@shared/ticket-store";
import { getSupabaseClient } from "@/lib/supabase/client";
import { parseCsv } from "@/lib/editor/ticket-import";

export type TicketDanceRole = (typeof TICKET_DANCE_ROLES)[number];

export type FreePassPayment = "free" | "cash";

/** One person to give a free or cash pass to (pass = a pass id of the section). */
export interface FreePassDraft {
  pass: string;
  name: string;
  email: string;
  role: TicketDanceRole | "";
  /** Free (extra to the seats) or paid in cash (takes a seat). */
  payment: FreePassPayment;
  /** The cash paid as typed ("25", "22,50"); only read for a cash pass. */
  amount: string;
}

export type FreePassProblem = "name" | "email" | "role" | "pass" | "amount";

export interface FreePassRow extends FreePassDraft {
  /** What is missing or wrong (empty = ready to give). */
  problems: FreePassProblem[];
}

export interface GivenFreePass {
  number: string;
  name: string;
  email: string;
  passId: string;
  passName: string;
  role: string;
  status: "valid" | "void";
  createdAt: number;
  emailed: boolean;
  payment: FreePassPayment;
  /** Paid in cash (smallest currency unit); 0 for a free pass. */
  amount: number;
}

export type GiveResult = { ok: true; number: string; emailed: boolean } | { ok: false; error: string };

/** The batch size of one give request (server: FREE_PASSES_PER_REQUEST). */
export const FREE_PASS_BATCH = 25;

/** A template organizers fill in a spreadsheet. */
export const FREE_PASS_CSV_TEMPLATE = "name,email,role,pass,paid\nAna Example,ana@example.com,Leader,Full pass,\nLuis Example,luis@example.com,Follower,Full pass,25\n";

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** A dance role as typed ("leader", "Role Rotation") → the fixed value, or "". */
export function freePassRole(value: string): TicketDanceRole | "" {
  const key = value.toLowerCase().replace(/[\s_-]/g, "");
  return TICKET_DANCE_ROLES.find((r) => r.toLowerCase() === key) ?? "";
}

/** What a row still needs before it can be given. */
export function freePassProblems(row: FreePassDraft, passIds: readonly string[]): FreePassProblem[] {
  const problems: FreePassProblem[] = [];
  if (!row.name.trim()) problems.push("name");
  if (!EMAIL_RE.test(row.email.trim())) problems.push("email");
  if (!row.role) problems.push("role");
  if (!passIds.includes(row.pass)) problems.push("pass");
  if (row.payment === "cash" && parsePriceToCents(row.amount) === null) problems.push("amount");
  return problems;
}

/** Cents as an amount to edit ("25", "22.50"). */
export function cashAmountText(cents: number): string {
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
}

const FREE_WORDS = ["", "free", "no", "gratis", "invitación", "invitacion"];
const CASH_WORDS = ["cash", "yes", "y", "paid", "si", "sí", "efectivo", "pagado"];

/**
 * The optional "paid" cell of a CSV row: empty or "free" → a free pass; an amount ("25",
 * "€22,50") → paid in cash that much; "cash"/"yes"/"efectivo" → paid in cash at the pass's
 * price. Anything else stays a cash pass with that text, flagged until fixed.
 */
export function freePassPayment(value: string, passPrice: number | undefined): Pick<FreePassDraft, "payment" | "amount"> {
  const v = value.trim().toLowerCase();
  if (FREE_WORDS.includes(v)) return { payment: "free", amount: "" };
  if (CASH_WORDS.includes(v)) return { payment: "cash", amount: passPrice === undefined ? "" : cashAmountText(passPrice) };
  // Only a currency sign or code around the amount is dropped ("€22,50", "25 EUR"): a sign or
  // any other text ("-25", "refund 25") stays, so the row is flagged instead of read as cash.
  return { payment: "cash", amount: value.trim().replace(/^(?:[€$£]|[A-Za-z]{3}(?=\s|\d))\s*|(?<=\d)\s*(?:[€$£]|[A-Za-z]{3})$/g, "") };
}

type CsvField = "name" | "email" | "role" | "pass" | "paid";

const HEADERS: Record<CsvField, readonly string[]> = {
  name: ["name", "full name", "nombre", "nombre completo"],
  email: ["email", "e-mail", "mail", "correo", "correo electrónico"],
  role: ["role", "dance role", "rol", "rol de baile"],
  pass: ["pass", "pass type", "ticket", "pase", "entrada"],
  paid: ["paid", "cash", "payment", "paid in cash", "pagado", "efectivo", "pago"],
};

/**
 * A CSV with a header row (name, email, role, pass and an optional paid column, in any order;
 * English or Spanish headers) → rows to check. The pass is matched by its name (any case) or
 * id; "paid" is read by freePassPayment (no column = all free). Throws when a required column
 * is missing, naming it.
 */
export function freePassesFromCsv(text: string, passes: readonly { id: string; name: string; price?: number }[]): FreePassRow[] {
  const [header, ...lines] = parseCsv(text);
  const cells = (header ?? []).map((h) => h.trim().toLowerCase());
  const column = (field: CsvField) => cells.findIndex((h) => HEADERS[field].includes(h));
  const at = { name: column("name"), email: column("email"), role: column("role"), pass: column("pass") };
  const missing = (Object.keys(at) as (keyof typeof at)[]).filter((k) => at[k] < 0);
  const paidAt = column("paid");
  if (missing.length) throw new Error(`The CSV needs a header row with: ${missing.join(", ")} (name, email, role, pass).`);
  const passIds = passes.map((p) => p.id);
  return lines
    .filter((line) => line.some((cell) => cell.trim()))
    .map((line) => {
      const typedPass = (line[at.pass] ?? "").trim();
      const pass = passes.find((p) => p.id === typedPass || p.name.trim().toLowerCase() === typedPass.toLowerCase());
      const draft: FreePassDraft = {
        name: (line[at.name] ?? "").trim(),
        email: (line[at.email] ?? "").trim(),
        role: freePassRole((line[at.role] ?? "").trim()),
        pass: pass?.id ?? typedPass,
        ...freePassPayment(paidAt < 0 ? "" : line[paidAt] ?? "", pass?.price),
      };
      return { ...draft, problems: freePassProblems(draft, passIds) };
    });
}

async function post<T>(path: string, body: Record<string, unknown>, fallback: string): Promise<T> {
  const { data } = await getSupabaseClient().auth.getSession();
  const token = data.session?.access_token;
  const res = await fetch(`/api/v1/tickets/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(120_000),
  });
  const json = await res.json().catch(() => ({})) as T & { error?: string };
  if (!res.ok) throw new Error(json.error || `${fallback} (${String(res.status)})`);
  return json;
}

/**
 * Give the free passes in batches of 25; `onProgress(done)` after each batch. One result per
 * person, in order. A batch that fails as a whole throws (the earlier batches stay given).
 */
export async function giveFreePasses(
  pageId: string,
  page: Record<string, string>,
  section: { id: string; content: Record<string, unknown> },
  people: readonly FreePassDraft[],
  onProgress?: (done: number) => void,
): Promise<GiveResult[]> {
  const results: GiveResult[] = [];
  for (let i = 0; i < people.length; i += FREE_PASS_BATCH) {
    const batch = people.slice(i, i + FREE_PASS_BATCH).map((p) => ({
      pass: p.pass, name: p.name.trim(), email: p.email.trim(), role: p.role,
      ...(p.payment === "cash" ? { payment: "cash" as const, amount: parsePriceToCents(p.amount) ?? 0 } : {}),
    }));
    const json = await post<{ results?: GiveResult[] }>("free-passes", { pageId, page, section, people: batch }, "The free passes could not be given");
    results.push(...(json.results ?? []));
    onProgress?.(results.length);
  }
  return results;
}

export async function fetchFreePasses(pageId: string, sectionId: string): Promise<GivenFreePass[]> {
  const json = await post<{ passes?: GivenFreePass[] }>("free-passes/list", { pageId, sectionId }, "The free passes could not be read");
  return Array.isArray(json.passes) ? json.passes : [];
}

export async function cancelFreePass(pageId: string, sectionId: string, number: string): Promise<void> {
  await post("free-passes/void", { pageId, sectionId, number }, "The free pass could not be cancelled");
}

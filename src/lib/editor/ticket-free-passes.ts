/**
 * @file ticket-free-passes.ts
 * @description The editor's side of a Ticket store section's Free passes (owner 2026-12-03):
 * read a CSV (name, email, role, pass) into rows to check, give them in batches of 25 (one
 * request each, so a long list never times out), list the given passes and cancel one.
 * Pure helpers (CSV → rows) + the calls to /api/v1/tickets/free-passes{,/list,/void}.
 */
import { TICKET_DANCE_ROLES } from "@shared/ticket-store";
import { getSupabaseClient } from "@/lib/supabase/client";
import { parseCsv } from "@/lib/editor/ticket-import";

export type TicketDanceRole = (typeof TICKET_DANCE_ROLES)[number];

/** One person to give a free pass to (pass = a pass id of the section). */
export interface FreePassDraft {
  pass: string;
  name: string;
  email: string;
  role: TicketDanceRole | "";
}

export type FreePassProblem = "name" | "email" | "role" | "pass";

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
}

export type GiveResult = { ok: true; number: string; emailed: boolean } | { ok: false; error: string };

/** The batch size of one give request (server: FREE_PASSES_PER_REQUEST). */
export const FREE_PASS_BATCH = 25;

/** A template organizers fill in a spreadsheet. */
export const FREE_PASS_CSV_TEMPLATE = "name,email,role,pass\nAna Example,ana@example.com,Leader,Full pass\n";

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
  return problems;
}

const HEADERS: Record<keyof FreePassDraft, readonly string[]> = {
  name: ["name", "full name", "nombre", "nombre completo"],
  email: ["email", "e-mail", "mail", "correo", "correo electrónico"],
  role: ["role", "dance role", "rol", "rol de baile"],
  pass: ["pass", "pass type", "ticket", "pase", "entrada"],
};

/**
 * A CSV with a header row (name, email, role, pass, in any order; English or Spanish headers)
 * → rows to check. The pass is matched by its name (any case) or id. Throws when a column is
 * missing, naming it.
 */
export function freePassesFromCsv(text: string, passes: readonly { id: string; name: string }[]): FreePassRow[] {
  const [header, ...lines] = parseCsv(text);
  const cells = (header ?? []).map((h) => h.trim().toLowerCase());
  const column = (field: keyof FreePassDraft) => cells.findIndex((h) => HEADERS[field].includes(h));
  const at = { name: column("name"), email: column("email"), role: column("role"), pass: column("pass") };
  const missing = (Object.keys(at) as (keyof typeof at)[]).filter((k) => at[k] < 0);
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
    const batch = people.slice(i, i + FREE_PASS_BATCH).map((p) => ({ pass: p.pass, name: p.name.trim(), email: p.email.trim(), role: p.role }));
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

/**
 * @file ticket-import.ts
 * @description Turns a ticketing platform's export (CSV) into the rows the festival
 * project's `import_tickets()` takes (supabase-app/migrations/0014_attendee_identity.sql).
 * Platforms name their columns differently (Ticket Tailor, Eventbrite, a spreadsheet
 * typed by hand), so the columns are GUESSED from their headers and the organizer can
 * change every choice before importing. Pure: no DOM, no network.
 *
 * - `parseCsv`: RFC 4180 (quoted fields, doubled quotes, line breaks inside quotes),
 *   a UTF-8 byte-order mark, CRLF, and the separator Excel uses in the locale (comma,
 *   semicolon or tab, picked from the header line).
 * - `guessMapping`: one column per field from header synonyms (English and Spanish), then
 *   header words for the checkout questions (Instagram, team / faction, dance role). Two
 *   "Name" columns are a door list: the first is the order's BUYER, the second the
 *   attendee's own answer, and the email is the buyer's (Ticket Tailor's door list).
 * - `buildTicketRows`: the mapped rows. The ticket's holder is the attendee's answer when
 *   it names someone else (a friend in a group order, a full name that differs from the
 *   buyer's), else the buyer (the answer is often just a first name or a nickname, kept as
 *   the alias so the desk finds either). First + last name join when there is no full name
 *   column; a status that says cancelled / refunded / void makes the ticket void (the
 *   project keeps it, never deletes it); Instagram links and @handles become handles.
 * - `guessPassKind` / `guessTeam`: the defaults of the pass-kind and team tables the
 *   organizer reviews (any "Battle" type → Battle pass; "Piroufae(green)" → Piroufae;
 *   "you choose for me" → no team, set at the desk).
 * - `ticketSourceId`: the project's source id (`tickettailor`, `my-platform`) from a label.
 */
import type { TicketImportRow } from "@/lib/public/organizer-api";

export const TICKET_FIELDS = [
  "external_id", "full_name", "first_name", "last_name", "buyer_name", "answer_name", "holder_email", "buyer_email",
  "ticket_type", "order_ref", "status", "team", "dance_role", "instagram",
] as const;
export type TicketField = (typeof TICKET_FIELDS)[number];

/** Which CSV column (index) feeds each field; null = none. */
export type TicketMapping = Record<TicketField, number | null>;

/** Platforms with a ready source id. Any other platform gets its own from the name typed. */
export const TICKET_PLATFORMS = [
  { id: "tickettailor", label: "Ticket Tailor" },
  { id: "eventbrite", label: "Eventbrite" },
  { id: "manual", label: "Spreadsheet" },
] as const;

/** Lower case, accents folded, everything but letters and digits dropped: "E-mail address" → "emailaddress". */
function headerKey(header: string): string {
  return header
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

/** Header synonyms per field, most specific first (a header is used by one field only). */
const SYNONYMS: Record<TicketField, readonly string[]> = {
  external_id: ["ticketid", "ticketcode", "ticketnumber", "ticketreference", "ticketref", "ticketno", "barcode", "idticket", "identrada", "codigoentrada", "numeroentrada", "localizador", "id"],
  buyer_email: ["buyeremail", "purchaseremail", "orderemail", "customeremail", "bookeremail", "emailcomprador", "correocomprador"],
  holder_email: ["attendeeemail", "holderemail", "ticketholderemail", "guestemail", "email", "emailaddress", "correo", "correoelectronico", "mail"],
  full_name: ["attendeename", "holdername", "ticketholdername", "ticketholder", "guestname", "fullname", "name", "nombrecompleto", "nombreyapellidos", "asistente"],
  first_name: ["attendeefirstname", "holderfirstname", "firstname", "givenname", "forename", "nombre"],
  last_name: ["attendeelastname", "holderlastname", "lastname", "surname", "familyname", "apellidos", "apellido"],
  buyer_name: ["buyername", "purchasername", "ordername", "customername", "bookername", "nombrecomprador"],
  answer_name: ["preferredname", "nickname", "yourname", "attendeeanswer", "apodo"],
  ticket_type: ["tickettype", "ticketname", "tickettypename", "ticket", "type", "tipoentrada", "tipodeentrada", "entrada", "tipo"],
  order_ref: ["orderid", "ordernumber", "orderreference", "orderref", "order", "pedido", "numeropedido", "idpedido"],
  status: ["ticketstatus", "status", "estado", "orderstatus"],
  team: ["team", "faction", "equipo", "teamname"],
  dance_role: ["dancerole", "role", "rol", "roldebaile"],
  instagram: ["instagram", "instagramhandle", "ig"],
};

/** Words inside longer checkout-question headers ("Share your instagram (optional)", "Choose your faction"). */
const HEADER_WORDS: Partial<Record<TicketField, readonly string[]>> = {
  instagram: ["instagram"],
  team: ["faction", "team", "equipo", "house"],
  dance_role: ["role", "rol"],
};

/** The order fields claim headers in: ids and emails before the looser name and type matches. */
const CLAIM_ORDER: readonly TicketField[] = [
  "external_id", "buyer_email", "holder_email", "buyer_name", "answer_name", "first_name", "last_name", "full_name",
  "ticket_type", "order_ref", "status", "team", "dance_role", "instagram",
];

/** Guess each field's column from the headers; every header serves one field at most. */
export function guessMapping(headers: readonly string[]): TicketMapping {
  const keys = headers.map(headerKey);
  const used = new Set<number>();
  const mapping = Object.fromEntries(TICKET_FIELDS.map((f) => [f, null])) as TicketMapping;
  // A door list: two "Name" columns, the order's buyer first, the attendee's answer second; its email is the buyer's.
  const names = keys.flatMap((key, i) => (key === "name" ? [i] : []));
  const doorList = names.length >= 2;
  if (doorList) {
    mapping.buyer_name = names[0] ?? null;
    mapping.answer_name = names[1] ?? null;
    for (const i of names) used.add(i);
  }
  for (const field of CLAIM_ORDER) {
    if (mapping[field] !== null) continue;
    // In a door list the plain email column belongs to the buyer.
    if (doorList && field === "holder_email") continue;
    for (const synonym of SYNONYMS[field].map(headerKey)) {
      const index = keys.findIndex((key, i) => !used.has(i) && key === synonym);
      if (index >= 0) {
        mapping[field] = index;
        used.add(index);
        break;
      }
    }
  }
  if (doorList && mapping.buyer_email === null) {
    const index = keys.findIndex((key, i) => !used.has(i) && SYNONYMS.holder_email.map(headerKey).includes(key));
    if (index >= 0) {
      mapping.buyer_email = index;
      used.add(index);
    }
  }
  for (const [field, words] of Object.entries(HEADER_WORDS) as [TicketField, readonly string[]][]) {
    if (mapping[field] !== null) continue;
    const index = keys.findIndex((key, i) => !used.has(i) && words.some((w) => key.includes(w)));
    if (index >= 0) {
      mapping[field] = index;
      used.add(index);
    }
  }
  return mapping;
}

/** The separator of a CSV: the one that appears most in the header line outside quotes. */
function detectSeparator(text: string): string {
  const line = text.split(/\r?\n/, 1)[0] ?? "";
  let best = ",";
  let bestCount = 0;
  for (const sep of [",", ";", "\t"]) {
    let count = 0;
    let quoted = false;
    for (const char of line) {
      if (char === '"') quoted = !quoted;
      else if (char === sep && !quoted) count += 1;
    }
    if (count > bestCount) {
      best = sep;
      bestCount = count;
    }
  }
  return best;
}

/** Parse CSV text into rows of fields (blank lines dropped). */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, "");
  const sep = detectSeparator(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text.charAt(i);
    if (quoted) {
      if (char === '"') {
        if (text.charAt(i + 1) === '"') {
          field += '"';
          i += 1;
        } else quoted = false;
      } else field += char;
    } else if (char === '"' && field === "") quoted = true;
    else if (char === sep) {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text.charAt(i + 1) === "\n") i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += char;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

const VOID_STATUS = /cancel|refund|void|invalid|revok|delet|annul|reembols|anulad|devuelt|rechaz/i;

/** A name for comparing: lower case, accents folded, spaces collapsed. */
function nameKey(name: string): string {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * Who holds the ticket: the attendee's answer when it names someone other than the buyer
 * (a friend in a group order, or a different full name), else the buyer (an answer that is
 * the buyer's first name or a nickname).
 */
export function ticketHolder(answer: string, buyer: string, orderSize: number): string {
  if (!answer) return buyer;
  if (!buyer) return answer;
  const a = nameKey(answer);
  const b = nameKey(buyer);
  if (a === b || b.startsWith(a + " ")) return buyer;
  if (a.split(" ").length >= 2 || orderSize > 1) return answer;
  return buyer;
}

/** An Instagram handle from what people type: a profile link, `@handle` or `handle`; null when it is not one. */
export function instagramHandle(value: string): string | null {
  const text = value.trim();
  const fromLink = /instagram\.com\/([A-Za-z0-9._]{1,30})/i.exec(text)?.[1];
  const handle = (fromLink ?? text).replace(/^@/, "");
  return /^[A-Za-z0-9._]{1,30}$/.test(handle) ? handle : null;
}

/** The default pass kind of a ticket type (the organizer reviews every one before importing). */
export function guessPassKind(ticketType: string): string {
  if (/battle|batalla/i.test(ticketType)) return "Battle pass";
  if (/day pass|day ticket|pase de d[ií]a|1 d[ií]a/i.test(ticketType)) return "Day pass";
  if (/party|fiesta/i.test(ticketType)) return "Party pass";
  return "Full pass";
}

/** The default team of a checkout answer: "Piroufae(green)" → "Piroufae"; "you choose for me" → "" (set at the desk). */
export function guessTeam(answer: string): string {
  if (/choose for me|adventur|random|surprise|any team|elige|cualquier|sorpr|sorteo/i.test(answer)) return "";
  const name = answer.replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
  return name ? name.charAt(0).toUpperCase() + name.slice(1) : "";
}

/** The distinct non-empty values of a column with how often each appears, most frequent first. */
export function columnValues(data: readonly (readonly string[])[], index: number | null): { value: string; count: number }[] {
  if (index === null) return [];
  const counts = new Map<string, number>();
  for (const row of data) {
    const value = (row[index] ?? "").trim();
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

export interface TicketRowOptions {
  /** Ticket type → pass kind (missing types get `guessPassKind`). */
  passKinds?: Readonly<Record<string, string>>;
  /** Checkout team answer → team name ("" = no team; missing answers get `guessTeam`). */
  teams?: Readonly<Record<string, string>>;
}

export interface BuiltTicketRows {
  rows: TicketImportRow[];
  /** Data rows without a ticket id (not sent: the project would skip them too). */
  withoutId: number;
}

/** The import rows from the CSV data rows (header excluded) under a mapping. */
export function buildTicketRows(data: readonly (readonly string[])[], mapping: TicketMapping, options: TicketRowOptions = {}): BuiltTicketRows {
  const cell = (row: readonly string[], field: TicketField): string => {
    const index = mapping[field];
    return index === null ? "" : (row[index] ?? "").trim();
  };
  const orderSizes = new Map<string, number>();
  for (const row of data) {
    const order = cell(row, "order_ref");
    if (order && cell(row, "external_id")) orderSizes.set(order, (orderSizes.get(order) ?? 0) + 1);
  }
  const out: TicketImportRow[] = [];
  let withoutId = 0;
  for (const row of data) {
    const externalId = cell(row, "external_id");
    if (!externalId) {
      withoutId += 1;
      continue;
    }
    const answer = cell(row, "answer_name");
    const buyer = cell(row, "buyer_name");
    const full = cell(row, "full_name") || [cell(row, "first_name"), cell(row, "last_name")].filter(Boolean).join(" ");
    const holder = full || ticketHolder(answer, buyer, orderSizes.get(cell(row, "order_ref")) ?? 1);
    const status = cell(row, "status");
    const type = cell(row, "ticket_type");
    const teamAnswer = cell(row, "team");
    const team = teamAnswer ? (options.teams?.[teamAnswer] ?? guessTeam(teamAnswer)) : "";
    out.push({
      external_id: externalId,
      holder_name: holder || null,
      holder_alias: answer && nameKey(answer) !== nameKey(holder) ? answer : null,
      buyer_name: buyer || null,
      holder_email: cell(row, "holder_email") || null,
      buyer_email: cell(row, "buyer_email") || null,
      ticket_type: type || null,
      pass_kind: type ? (options.passKinds?.[type] ?? guessPassKind(type)) || null : null,
      order_ref: cell(row, "order_ref") || null,
      status: status && VOID_STATUS.test(status) ? "void" : "valid",
      instagram: instagramHandle(cell(row, "instagram")),
      team: team || null,
      dance_role: cell(row, "dance_role") || null,
    });
  }
  return { rows: out, withoutId };
}

/** A source id the project accepts (`^[a-z0-9][a-z0-9_-]{0,39}$`) from a platform name; "" when nothing is left. */
export function ticketSourceId(label: string): string {
  return label
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^[-_]+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
}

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
 * - `guessMapping`: one column per field from header synonyms (English and Spanish).
 * - `buildTicketRows`: the mapped rows; first + last name join when there is no full
 *   name column; a status column that says cancelled / refunded / void makes the
 *   ticket void (the project keeps it, never deletes it).
 * - `ticketSourceId`: the project's source id (`tickettailor`, `my-platform`) from a label.
 */
import type { TicketImportRow } from "@/lib/public/organizer-api";

export const TICKET_FIELDS = ["external_id", "full_name", "first_name", "last_name", "holder_email", "buyer_email", "ticket_type", "order_ref", "status"] as const;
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
  ticket_type: ["tickettype", "ticketname", "tickettypename", "ticket", "type", "tipoentrada", "tipodeentrada", "entrada", "tipo"],
  order_ref: ["orderid", "ordernumber", "orderreference", "orderref", "order", "pedido", "numeropedido", "idpedido"],
  status: ["ticketstatus", "status", "estado", "orderstatus"],
};

/** The order fields claim headers in: ids and emails before the looser name and type matches. */
const CLAIM_ORDER: readonly TicketField[] = ["external_id", "buyer_email", "holder_email", "first_name", "last_name", "full_name", "ticket_type", "order_ref", "status"];

/** Guess each field's column from the headers; every header serves one field at most. */
export function guessMapping(headers: readonly string[]): TicketMapping {
  const keys = headers.map(headerKey);
  const used = new Set<number>();
  const mapping = Object.fromEntries(TICKET_FIELDS.map((f) => [f, null])) as TicketMapping;
  for (const field of CLAIM_ORDER) {
    for (const synonym of SYNONYMS[field].map(headerKey)) {
      const index = keys.findIndex((key, i) => !used.has(i) && key === synonym);
      if (index >= 0) {
        mapping[field] = index;
        used.add(index);
        break;
      }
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

export interface BuiltTicketRows {
  rows: TicketImportRow[];
  /** Data rows without a ticket id (not sent: the project would skip them too). */
  withoutId: number;
}

/** The import rows from the CSV data rows (header excluded) under a mapping. */
export function buildTicketRows(data: readonly (readonly string[])[], mapping: TicketMapping): BuiltTicketRows {
  const cell = (row: readonly string[], field: TicketField): string => {
    const index = mapping[field];
    return index === null ? "" : (row[index] ?? "").trim();
  };
  const out: TicketImportRow[] = [];
  let withoutId = 0;
  for (const row of data) {
    const externalId = cell(row, "external_id");
    if (!externalId) {
      withoutId += 1;
      continue;
    }
    const name = cell(row, "full_name") || [cell(row, "first_name"), cell(row, "last_name")].filter(Boolean).join(" ");
    const status = cell(row, "status");
    out.push({
      external_id: externalId,
      holder_name: name || null,
      holder_email: cell(row, "holder_email") || null,
      buyer_email: cell(row, "buyer_email") || null,
      ticket_type: cell(row, "ticket_type") || null,
      order_ref: cell(row, "order_ref") || null,
      status: status && VOID_STATUS.test(status) ? "void" : "valid",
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

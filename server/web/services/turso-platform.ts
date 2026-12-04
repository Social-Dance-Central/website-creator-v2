/**
 * @file turso-platform.ts
 * @description The Ticket store's database provisioning (Admin → Ticket store): each site gets
 * its OWN Turso database, created by the editor through Turso's Platform API
 * (https://api.turso.tech/v1, the endpoints @tursodatabase/api calls), never by hand:
 *  - `GET  /organizations/{org}/databases/{name}`            → `{ database: { Name, DbId, Hostname } }`
 *  - `POST /organizations/{org}/databases` `{ name, group }`  → `{ database: { Name, DbId, Hostname } }`
 *  - `POST /organizations/{org}/databases/{name}/auth/tokens?expiration=never&authorization=full-access`
 *    → `{ jwt }`
 *  - `POST /organizations/{org}/databases/{name}/auth/rotate` invalidates every token so far.
 * The database name is derived from the page id (`ticketDatabaseName`), so asking twice finds
 * the same database. The token is returned to the admin ONCE (to paste into the site's Railway
 * service as TURSO_AUTH_TOKEN) and never stored or logged by the editor; only the database URL
 * (not a secret) is stored on the page by the editor client.
 * It also reads a section's door list for the editor (`readTicketDoorList`): a READ-ONLY token
 * that expires after 5 minutes (`?expiration=5m&authorization=read-only`), minted per read and
 * thrown away, then one Hrana `/v2/pipeline` query.
 */
import { parseTicketDbUrl, ticketDatabaseName } from "../../shared/ticket-store.js";

const TURSO_API = "https://api.turso.tech/v1";
const TURSO_TIMEOUT_MS = 20_000;

export interface TursoPlatformConfig {
  token: string;
  org: string;
  group: string;
}

export interface TicketDatabase {
  name: string;
  url: string;
  token: string;
  created: boolean;
}

export class TursoPlatformError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "TursoPlatformError";
  }
}

/** The Platform API settings from the editor's env, or null when the feature is off. */
export function tursoPlatformConfig(env: { TURSO_PLATFORM_API_TOKEN?: string; TURSO_ORG?: string; TURSO_GROUP?: string }): TursoPlatformConfig | null {
  const token = env.TURSO_PLATFORM_API_TOKEN?.trim();
  const org = env.TURSO_ORG?.trim();
  if (!token || !org) return null;
  return { token, org, group: env.TURSO_GROUP?.trim() || "default" };
}

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

async function call(fetchFn: FetchLike, config: TursoPlatformConfig, path: string, init: RequestInit = {}): Promise<{ status: number; json: unknown }> {
  const res = await fetchFn(TURSO_API + path, {
    ...init,
    redirect: "error",
    signal: AbortSignal.timeout(TURSO_TIMEOUT_MS),
    headers: { Authorization: "Bearer " + config.token, Accept: "application/json", "Content-Type": "application/json" },
  });
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { status: res.status, json };
}

function apiError(what: string, status: number, json: unknown): TursoPlatformError {
  const message = json && typeof json === "object" && typeof (json as { error?: unknown }).error === "string" ? (json as { error: string }).error : "";
  return new TursoPlatformError(`Turso could not ${what} (${String(status)}${message ? `: ${message.slice(0, 200)}` : ""})`, status);
}

function hostnameOf(json: unknown): string | null {
  const db = json && typeof json === "object" ? (json as { database?: { Hostname?: unknown } }).database : undefined;
  const url = parseTicketDbUrl(typeof db?.Hostname === "string" ? "libsql://" + db.Hostname : null);
  return url;
}

/**
 * The site's Ticket store database (created when missing) and a NEW full-access token for
 * it. `rotate` first invalidates every earlier token (a leaked one, or a fresh start).
 */
export async function provisionTicketDatabase(
  pageId: string,
  config: TursoPlatformConfig,
  options: { rotate?: boolean; fetchFn?: FetchLike } = {},
): Promise<TicketDatabase> {
  const fetchFn: FetchLike = options.fetchFn ?? ((url, init) => fetch(url, init));
  const name = ticketDatabaseName(pageId);
  const base = `/organizations/${encodeURIComponent(config.org)}/databases`;

  let created = false;
  const existing = await call(fetchFn, config, `${base}/${name}`);
  let url: string | null;
  if (existing.status === 200) {
    url = hostnameOf(existing.json);
  } else if (existing.status === 404) {
    const made = await call(fetchFn, config, base, { method: "POST", body: JSON.stringify({ name, group: config.group }) });
    if (made.status !== 200 && made.status !== 201) throw apiError("create the database", made.status, made.json);
    url = hostnameOf(made.json);
    created = true;
  } else {
    throw apiError("look up the database", existing.status, existing.json);
  }
  if (!url) throw new TursoPlatformError("Turso answered without a database address", 502);

  if (options.rotate && !created) {
    const rotated = await call(fetchFn, config, `${base}/${name}/auth/rotate`, { method: "POST" });
    if (rotated.status !== 200 && rotated.status !== 204) throw apiError("rotate the database tokens", rotated.status, rotated.json);
  }
  const minted = await call(fetchFn, config, `${base}/${name}/auth/tokens?expiration=never&authorization=full-access`, {
    method: "POST",
    body: JSON.stringify({ permissions: { read_attach: { databases: [] } } }),
  });
  const jwt = minted.json && typeof minted.json === "object" ? (minted.json as { jwt?: unknown }).jwt : undefined;
  if (minted.status !== 200 || typeof jwt !== "string" || !jwt) throw apiError("create a database token", minted.status, minted.json);
  return { name, url, token: jwt, created };
}

/** One sold ticket as the door list shows it. */
export interface DoorListTicket {
  number: string;
  holderName: string;
  holderEmail: string | null;
  passName: string;
  passKind: string | null;
  role: string | null;
  status: "valid" | "void";
  /** ms since epoch, or null. */
  checkedInAt: number | null;
  buyerName: string | null;
  buyerEmail: string;
  /** ms since epoch. */
  boughtAt: number;
}

type HranaValue = { type: string; value?: string | number | null };

function hranaValue(v: HranaValue | undefined): string | number | null {
  if (!v || v.type === "null" || v.value === undefined || v.value === null) return null;
  if (v.type === "integer") return Number(v.value);
  if (v.type === "float") return typeof v.value === "number" ? v.value : Number(v.value);
  return typeof v.value === "string" ? v.value : String(v.value);
}

const DOOR_LIST_SQL =
  "SELECT t.number, t.holder_name, t.holder_email, t.pass_name, t.pass_kind, t.dance_role, t.status,"
  + " t.checked_in_at, o.buyer_name, t.buyer_email, t.created_at"
  + " FROM tickets t LEFT JOIN ticket_orders o ON o.id = t.order_id"
  + " WHERE t.store_id = ? ORDER BY t.pass_name, t.holder_name COLLATE NOCASE, t.number";

/**
 * The door list of one Ticket store section (`storeId` = the section id): every ticket sold,
 * read from the site's own database with a READ-ONLY token that expires after 5 minutes,
 * minted for this one read and never stored or logged. A database without sales yet (no
 * tables) is an empty list.
 */
/** A site's ticket database, opened for the editor: its https address and a 5-minute token. */
export interface OpenTicketDatabase {
  url: string;
  token: string;
}

/**
 * Open the page's ticket database for one editor request: looks it up and mints a token that
 * expires in 5 minutes, read-only (door list) or full-access (promo codes). Never stored.
 */
export async function openTicketDatabase(
  pageId: string,
  config: TursoPlatformConfig,
  access: "read-only" | "full-access",
  options: { fetchFn?: FetchLike } = {},
): Promise<OpenTicketDatabase> {
  const fetchFn: FetchLike = options.fetchFn ?? ((url, init) => fetch(url, init));
  const name = ticketDatabaseName(pageId);
  const base = `/organizations/${encodeURIComponent(config.org)}/databases`;
  const found = await call(fetchFn, config, `${base}/${name}`);
  if (found.status === 404) throw new TursoPlatformError("This site has no ticket database yet (Admin → Ticket store → Create database).", 404);
  if (found.status !== 200) throw apiError("look up the database", found.status, found.json);
  const url = hostnameOf(found.json);
  if (!url) throw new TursoPlatformError("Turso answered without a database address", 502);
  const minted = await call(fetchFn, config, `${base}/${name}/auth/tokens?expiration=5m&authorization=${access}`, {
    method: "POST",
    body: JSON.stringify({ permissions: { read_attach: { databases: [] } } }),
  });
  const jwt = minted.json && typeof minted.json === "object" ? (minted.json as { jwt?: unknown }).jwt : undefined;
  if (minted.status !== 200 || typeof jwt !== "string" || !jwt) {
    throw apiError(access === "read-only" ? "create a read token" : "create a write token", minted.status, minted.json);
  }
  return { url: url.replace(/^libsql:\/\//, "https://"), token: jwt };
}

export async function readTicketDoorList(
  pageId: string,
  storeId: string,
  config: TursoPlatformConfig,
  options: { fetchFn?: FetchLike } = {},
): Promise<DoorListTicket[]> {
  const fetchFn: FetchLike = options.fetchFn ?? ((url, init) => fetch(url, init));
  const { url, token: jwt } = await openTicketDatabase(pageId, config, "read-only", { fetchFn });

  const res = await fetchFn(url + "/v2/pipeline", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(TURSO_TIMEOUT_MS),
    headers: { Authorization: "Bearer " + jwt, "Content-Type": "application/json" },
    body: JSON.stringify({
      requests: [
        { type: "execute", stmt: { sql: DOOR_LIST_SQL, args: [{ type: "text", value: storeId }] } },
        { type: "close" },
      ],
    }),
  });
  if (!res.ok) throw new TursoPlatformError(`The ticket database answered ${String(res.status)}`, 502);
  const body = await res.json() as {
    results?: { type: string; error?: { message?: string }; response?: { result?: { rows?: HranaValue[][] } } }[];
  };
  const first = body.results?.[0];
  if (!first || first.type !== "ok") {
    // No sale yet: server.js creates its tables on the first order.
    if (/no such table/i.test(first?.error?.message ?? "")) return [];
    throw new TursoPlatformError("The ticket database could not be read", 502);
  }
  return (first.response?.result?.rows ?? []).map((row) => {
    const [number, holderName, holderEmail, passName, passKind, role, status, checkedInAt, buyerName, buyerEmail, createdAt] = row.map(hranaValue);
    return {
      number: String(number ?? ""),
      holderName: String(holderName ?? ""),
      holderEmail: typeof holderEmail === "string" ? holderEmail : null,
      passName: String(passName ?? ""),
      passKind: typeof passKind === "string" ? passKind : null,
      role: typeof role === "string" ? role : null,
      status: status === "void" ? "void" : "valid",
      checkedInAt: typeof checkedInAt === "number" ? checkedInAt : null,
      buyerName: typeof buyerName === "string" ? buyerName : null,
      buyerEmail: String(buyerEmail ?? ""),
      boughtAt: typeof createdAt === "number" ? createdAt : 0,
    };
  });
}

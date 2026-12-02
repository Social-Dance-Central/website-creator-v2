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

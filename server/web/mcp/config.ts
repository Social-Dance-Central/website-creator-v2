/**
 * @file server/web/mcp/config.ts
 * @description Where the Claude connector lives and who signs people in to it. The connector is a
 * remote MCP server at `<editor origin>/mcp`; it is only a resource server: Supabase Auth (its
 * OAuth 2.1 server) is the authorization server that Claude sends people to. `connectorConfig`
 * returns null when the connector is switched off or cannot be addressed, and the routes are then
 * not mounted at all.
 */
import type { WebEnv } from "../config/env.js";

export interface ConnectorConfig {
  /** The connector's public URL: what a person enters in Claude, and the `resource` of its metadata. */
  resourceUrl: URL;
  /** The authorization server's issuer: Supabase Auth of this editor's project. */
  issuer: string;
}

type ConnectorEnv = Pick<WebEnv, "NODE_ENV" | "PORT" | "APP_ORIGIN" | "VITE_SUPABASE_URL" | "CLAUDE_CONNECTOR">;

export function connectorConfig(env: ConnectorEnv): ConnectorConfig | null {
  const production = env.NODE_ENV === "production";
  const enabled = env.CLAUDE_CONNECTOR === "on" || (env.CLAUDE_CONNECTOR === undefined && !production);
  if (!enabled || !env.VITE_SUPABASE_URL) return null;
  // A public editor must say where it is: the address in the metadata is what Claude compares
  // with the URL the person typed, so it is never taken from a request's Host header there.
  // A blank APP_ORIGIN (as in .env.example) is not an address: treat it as unset.
  const configured = env.APP_ORIGIN?.trim() || undefined;
  const origin = configured ?? (production ? undefined : `http://localhost:${String(env.PORT)}`);
  if (!origin) return null;
  try {
    return {
      resourceUrl: new URL("/mcp", origin),
      issuer: `${env.VITE_SUPABASE_URL.replace(/\/+$/, "")}/auth/v1`,
    };
  } catch {
    return null;
  }
}

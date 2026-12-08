/**
 * @file connector-asker.ts
 * @description Who is asking to connect to an editor account, judged by the one thing an app
 * cannot choose freely: the address the browser is sent back to with the grant. The name an app
 * gives itself when it registers is free text (any app can call itself "Claude"), so the approval
 * page (`src/pages/OAuthConsent.tsx`) names the asker from this instead:
 * - `claude`: Claude's own return address (claude.ai on the web, the desktop and mobile apps);
 * - `local`: an app on the person's own computer (Claude Code and developer tools return to a
 *   loopback address, on any port);
 * - `other`: anything else. The editor does not connect to those: approving would hand a token
 *   that acts as the person to a site nobody has looked at.
 * To let another app connect, add its exact return address here.
 */

/**
 * Where Claude's hosted apps send people back. Anthropic's connector documentation gives this
 * one address ("register exactly this redirect URI"):
 * https://claude.com/docs/connectors/building/authentication
 */
const CLAUDE_RETURN_ADDRESSES: ReadonlySet<string> = new Set(["https://claude.ai/api/mcp/auth_callback"]);

const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(["localhost", "127.0.0.1", "[::1]"]);

export interface ConnectorAsker {
  kind: "claude" | "local" | "other";
  /** The host the browser goes back to, to show the person. */
  host: string;
}

/**
 * @param returnAddress the redirect address of the request, or the address Supabase gives to
 * continue to (the same address with the grant in its query)
 */
export function connectorAsker(returnAddress: string): ConnectorAsker {
  let url: URL;
  try {
    url = new URL(returnAddress);
  } catch {
    return { kind: "other", host: returnAddress };
  }
  const host = url.hostname;
  if (CLAUDE_RETURN_ADDRESSES.has(`${url.origin}${url.pathname}`)) return { kind: "claude", host };
  if ((url.protocol === "http:" || url.protocol === "https:") && LOOPBACK_HOSTS.has(host)) return { kind: "local", host };
  return { kind: "other", host: host || returnAddress };
}

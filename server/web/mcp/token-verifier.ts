/**
 * @file server/web/mcp/token-verifier.ts
 * @description Checks the bearer token Claude presents to the connector. The token is an ordinary
 * Supabase access token for the person who approved the connection (Supabase Auth's OAuth 2.1
 * server issues it), so it is verified exactly like every other request to this server
 * (`verifyAccessToken`), and every tool then acts with it under row-level security: the connector
 * can never do more than that person can do in the editor.
 */
import { OAuthError, OAuthErrorCode, type AuthInfo, type OAuthTokenVerifier } from "@modelcontextprotocol/server";
import { verifyAccessToken } from "../middleware/auth.js";

interface TokenClaims {
  exp?: unknown;
  client_id?: unknown;
  scope?: unknown;
}

/** The claims of a JWT, unverified: only read after `verifyAccessToken` accepted the token. */
function claimsOf(token: string): TokenClaims {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString());
    return typeof parsed === "object" && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

export const supabaseTokenVerifier: OAuthTokenVerifier = {
  async verifyAccessToken(token: string): Promise<AuthInfo> {
    const result = await verifyAccessToken(token);
    if (!result.ok) {
      if (result.reason === "unavailable") {
        // `server_error` is the code the bearer-auth helper answers with a 500; any other becomes a 400.
        throw new OAuthError(OAuthErrorCode.ServerError, "The sign-in service is unavailable; try again shortly");
      }
      throw new OAuthError(OAuthErrorCode.InvalidToken, "The access token is invalid or has expired");
    }
    const claims = claimsOf(token);
    if (typeof claims.exp !== "number") {
      throw new OAuthError(OAuthErrorCode.InvalidToken, "The access token carries no expiry");
    }
    return {
      token,
      // Tokens from the editor's own session carry no client id; only OAuth clients (Claude) do.
      clientId: typeof claims.client_id === "string" ? claims.client_id : "editor-session",
      scopes: typeof claims.scope === "string" ? claims.scope.split(" ").filter(Boolean) : [],
      expiresAt: claims.exp,
      extra: { userId: result.user.id },
    };
  },
};

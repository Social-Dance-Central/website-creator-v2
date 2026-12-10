/**
 * @file server/web/routes/mcp.ts
 * @description The Claude connector: a remote MCP server at `/mcp` that people add to Claude
 * (claude.ai, the desktop app, Claude Code) as a custom connector, so Claude can work with their
 * websites in the editor with their own sign-in. This server is only the resource server. It
 * - answers a request without a valid token with `401` and a `WWW-Authenticate` challenge naming
 *   the metadata document below (that is how Claude starts the sign-in);
 * - serves that document (RFC 9728 protected resource metadata), which names Supabase Auth of this
 *   project as the authorization server: Claude registers itself there, the person approves on the
 *   editor's `/oauth/consent` page, and Supabase issues the token;
 * - serves MCP statelessly: a fresh server per request, built for the person the token belongs to.
 * Not under `/api/v1` and not behind its global limiter: Claude's requests come from a few shared
 * addresses, so `/mcp` has its own limits (per address before the token check, per person after).
 */
import { Router } from "express";
import type { NextFunction, Request, Response } from "express";
import { getOAuthProtectedResourceMetadataUrl, requireBearerAuth } from "@modelcontextprotocol/express";
import { toNodeHandler } from "@modelcontextprotocol/node";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { getLogger } from "../../shared/logger.js";
import { env } from "../config/env.js";
import { connectorConfig, type ConnectorConfig } from "../mcp/config.js";
import { supabaseTokenVerifier } from "../mcp/token-verifier.js";
import { registerConnectorTools } from "../mcp/tools.js";
import { collabHttpBase } from "../mcp/draft.js";
import { jsonBody, MCP_BODY_LIMIT } from "../middleware/json-body.js";
import { mcpAddressLimiter, mcpUserLimiter } from "../middleware/rate-limit.js";
import { createUserScopedClient } from "../services/supabase.js";

const SERVER_INFO = { name: "social-dance-central-editor", version: "1.0.0" } as const;
const INSTRUCTIONS =
  "Tools for the Social Dance Central website editor, acting as the signed-in person. "
  + "When the person asks to improve or fix a website's SEO: call improve_website with its address and do its four steps "
  + "without asking in between; the person reviews everything once, in the editor. It writes in the draft, so never call it for a question about how the website is doing or where it appears: "
  + "that is measure_website, which changes nothing. "
  + "When they ask only for a better SEO score or Google preview, or to change a website's titles in Google, descriptions, search phrases, or image and video descriptions: call get_draft, "
  + "then edit_draft with the changes the person asked for or agreed to; neither makes a paid search. "
  + "None of this may change how the website looks or reads: what visitors see on the page (headline, headings, paragraphs, contact details) stays as it is, unless the person's own message asks to change exactly such a text. Edits go into the editor's draft (each can be undone there) "
  + "and are never published by these tools: the person reviews them and presses Publish.";

/** What Claude reads to find out who signs people in: RFC 9728 protected resource metadata. */
function protectedResourceMetadata(config: ConnectorConfig): Record<string, unknown> {
  return {
    resource: config.resourceUrl.href,
    authorization_servers: [config.issuer],
    bearer_methods_supported: ["header"],
    resource_name: "Social Dance Central editor",
  };
}

function buildRoutes(config: ConnectorConfig): Router {
  const router = Router();
  const metadataUrl = getOAuthProtectedResourceMetadataUrl(config.resourceUrl);
  const metadata = protectedResourceMetadata(config);
  const sendMetadata = (_req: Request, res: Response): void => {
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.json(metadata);
  };
  // RFC 9728 puts the document under the resource's path; the bare path is the fallback Claude probes.
  router.get(new URL(metadataUrl).pathname, sendMetadata);
  router.get("/.well-known/oauth-protected-resource", sendMetadata);

  const handler = createMcpHandler(
    (ctx) => {
      const server = new McpServer(SERVER_INFO, { instructions: INSTRUCTIONS });
      // `requireBearerAuth` below already refused a request without a valid token.
      const userId = ctx.authInfo?.extra?.userId;
      if (ctx.authInfo && typeof userId === "string") {
        registerConnectorTools(server, createUserScopedClient(ctx.authInfo.token), userId, {
          token: ctx.authInfo.token,
          collab: { baseUrl: collabHttpBase(env), fetch: globalThis.fetch.bind(globalThis) },
        });
      }
      return server;
    },
    // Default response mode: one JSON body per call, because the tools send nothing before their result.
    { onerror: (error) => { getLogger().warn({ err: error }, "mcp connector request failed"); } },
  );
  const serve = toNodeHandler(handler);

  router.all(
    config.resourceUrl.pathname,
    // A browser opening the address (a page may use the slug "mcp") gets the page, not an OAuth
    // challenge: MCP clients never ask for HTML.
    (req: Request, _res: Response, next: NextFunction) => {
      if (req.method === "GET" && req.accepts(["text/event-stream", "application/json", "text/html"]) === "text/html") {
        next("route");
        return;
      }
      next();
    },
    mcpAddressLimiter,
    requireBearerAuth({ verifier: supabaseTokenVerifier, resourceMetadataUrl: metadataUrl }),
    mcpUserLimiter,
    jsonBody(MCP_BODY_LIMIT),
    (req: Request, res: Response) => { void serve(req, res, req.body); },
  );
  return router;
}

/** The connector's routes, or null when it is switched off (see `connectorConfig`). */
export function mcpRoutes(): Router | null {
  const config = connectorConfig(env);
  return config ? buildRoutes(config) : null;
}

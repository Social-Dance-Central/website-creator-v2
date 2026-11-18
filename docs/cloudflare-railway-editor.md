# Cloudflare to Railway: editor deployment

This configuration applies only to the editor web service. It does not apply to the worker or to
exported customer sites.

## Request path

Production editor traffic follows:

```text
Visitor -> Cloudflare -> Railway -> server/web/index.ts
```

Railway therefore sees a Cloudflare edge as its direct client. The editor must use Cloudflare's
single-value `CF-Connecting-IP` header for per-visitor rate limits, but only after proving that the
request actually passed through Cloudflare.

The shared header identifies requests from our Cloudflare configuration. Cloudflare's published
IP ranges are shared across customers; an IP allowlist alone would not identify our zone. This
keeps the setup to one header rule and one environment variable, with no proxy-hop counting or
IP-range maintenance. See Cloudflare's [visitor-header behavior](https://developers.cloudflare.com/fundamentals/reference/http-headers/)
and [origin override rules](https://developers.cloudflare.com/rules/origin-rules/features/).

## Cloudflare settings

1. Keep the editor DNS record proxied (orange cloud).
2. Use **SSL/TLS -> Full (strict)**.
3. Do not enable the **Remove visitor IP headers** Managed Transform.
4. Create a **Request Header Transform Rule** matching all requests for the editor hostname:
   - Operation: **Set static** (overwrite)
   - Header: `X-SDC-Origin-Verify`
   - Value: a random secret of at least 32 characters
5. Add a Cloudflare rate-limit rule for the public form endpoint where the plan supports it:
   - Path: `/api/v1/submit-form`
   - Method: `POST` when method matching is available
   - Characteristic: visitor IP

The transform must overwrite the header rather than preserve a caller-supplied value.

## Railway setting

Set this variable on the **web service** (and optionally the collab service, see below) to the same
value used by the Cloudflare transform:

```text
CLOUDFLARE_ORIGIN_SECRET=<same random 32+ character value>
```

Do not set it on the worker. `RAILWAY_ENVIRONMENT_ID` is injected by Railway automatically and
must not be configured manually.

The secret is optional in code to permit a safe rollout. Once it is set, the editor rejects any
request without both the matching origin header and a valid `CF-Connecting-IP`. Railway's direct
`GET`/`HEAD /api/v1/health` checks remain exempt from origin verification and API rate limiting.
The global API limiter runs once per request, before body parsing. Web Sentry error and transaction
hooks remove the origin header before sending events.

Until the secret is configured, Cloudflare visitor headers remain untrusted and requests may still
share a Cloudflare edge's rate-limit bucket. Deploying the code alone does not complete the fix.

### Collab service (optional)

The collab service (`collab.socialdancecentral.com`) reads the same rule from
`server/shared/client-ip.ts`, but **only to key** the pre-auth `/api/session` and `/api/flush`
rate limits; it never rejects a request for a missing or wrong header. Without the secret, a
request whose only address is Railway's `X-Real-IP` (the shared Cloudflare edge) gets no
pre-auth bucket, and both endpoints are limited per authenticated user instead, so one client
cannot throttle every editor behind an edge. To also bound unauthenticated calls per visitor:
first extend the transform rule's match to the collab host (e.g.
`http.host in {"websitecreator.socialdancecentral.com" "collab.socialdancecentral.com"}`), then
set `CLOUDFLARE_ORIGIN_SECRET` (the same value) on the collab service. A Cloudflare rate-limit
rule on the collab host's `/api/session` and `/api/flush` is the other option.

### Stats service (required setup)

The visitor statistics service (`server/stats`, Railway service `stats`) receives the
cookieless page-view beacon of every published site at
`https://statswebsitecreator.socialdancecentral.com/hit`
(the export bakes that address; override with the worker's `VISIT_STATS_URL`). It is a separate
service so editor deploys never restart it. It **needs Cloudflare in front**:

1. Add the custom domain `statswebsitecreator.socialdancecentral.com` to the `stats` service in the Railway
   dashboard and point a **proxied** (orange) DNS record at it.
2. Extend the origin-secret transform rule to the stats host, e.g.
   `http.host in {"websitecreator.socialdancecentral.com" "statswebsitecreator.socialdancecentral.com"}`.
3. Set `CLOUDFLARE_ORIGIN_SECRET` (same value), `SUPABASE_SERVICE_ROLE_KEY` and
   `VITE_SUPABASE_URL` on the `stats` service. In production it refuses to boot without the
   secret: without it every visitor's address is the shared Cloudflare edge, so all visitors
   would count as one and share one rate-limit bucket.
4. Keep IP geolocation on (the default): `CF-IPCountry` is the visitor's country.

Check: `GET /health` answers 200; a `POST /hit` without the header answers 403 through the
Railway URL and 400 (empty body) through Cloudflare.

## Rollout verification

Deploy the code first with the variable unset, create and enable the Cloudflare transform, and only
then set `CLOUDFLARE_ORIGIN_SECRET` on Railway. This avoids blocking the editor between the two
configuration changes. After Railway redeploys, verify:

1. The Cloudflare editor URL loads and `/api/v1/health` returns 200.
2. The Railway-provided public URL returns 403 for the editor and API routes.
3. The Railway-provided public URL still returns 200 for `/api/v1/health`.
4. Five form requests from one visitor reach the route, the sixth returns 429, and a different
   visitor is not rate-limited by the first visitor's quota.

Never log either the origin secret or raw visitor IPs while performing this check.

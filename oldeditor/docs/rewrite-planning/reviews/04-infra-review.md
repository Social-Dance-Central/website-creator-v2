# Infrastructure / DevOps Review

## Summary

Review of deployment, CI/CD, performance, monitoring, database, security infrastructure, and scalability concerns. Found several critical gaps in the original plan.

## 1. CI/CD

### Current State (Broken)

The existing CI at `.github/workflows/ci.yml` sets `continue-on-error: true` on lint — meaning lint failures are silently ignored. No build step exists in CI.

### Added to Plan

CI pipeline that **must fail the build** on any issue:
1. `npm ci` with dependency caching
2. `npm run lint` (no `continue-on-error`)
3. `npx tsc --noEmit`
4. `npm run test` (70% coverage threshold)
5. `npm run build`
6. Bundle size check (300KB gzip JS, 50KB CSS)
7. `npm audit --audit-level=high`

## 2. Performance & Monitoring

### Memory Management (Critical)

The current server uses `process.exit(1)` when RSS exceeds 500MB. This kills in-flight requests. **Resolved** by the two-service architecture: web service never runs exports (stays < 128MB), worker streams to R2 (stays < 256MB).

### Performance Budgets (Added)

| Metric | Budget |
|--------|--------|
| Editor LCP (3G) | < 2.5s |
| CLS | < 0.1 |
| Save latency | < 1s |
| Export job creation | < 500ms |
| Web service RSS | < 128MB |
| Worker RSS | < 256MB |
| Bundle size (gzip) | 300KB JS, 50KB CSS |

### Monitoring (Added)

- **Sentry** for error tracking (free tier)
- Railway health checks on `/api/v1/health`
- `server-timing` headers for measuring server-side latency from browser

## 3. Database & Storage

### Slug Column Migration

Must be additive only:
1. Add `slug` column with default value
2. Backfill from existing page titles
3. Add unique constraint after backfill + duplicate resolution
4. Both old and new apps tolerate the column existing

### RLS Policy Testing

**Gap identified**: No tests for Supabase RLS policies. Added recommendation for integration tests verifying User A cannot access User B's pages.

### R2 Configuration

- Set `Cache-Control: public, max-age=31536000, immutable` on all media objects
- Configure Cloudflare CDN in front of R2
- R2 lifecycle rule on `exports/` prefix (1 day) for artifact cache cleanup

## 4. Security Infrastructure

### Rate Limiting (Added)

| Endpoint | Limit | Window | Key |
|----------|-------|--------|-----|
| `POST /api/v1/submit-form` | 5 | 15 min | IP |
| `POST /api/v1/exports` | 10 | 1 hour | User ID |
| `POST /api/v1/upload-url` | 30 | 1 hour | User ID |
| Global | 100 | 1 min | IP |

### CORS (Added)

Allowlist: production domain, localhost (dev), Railway preview URLs. Separate permissive policy for `/api/v1/submit-form` (exported sites on arbitrary domains).

### CSP Headers (Added)

Via helmet middleware with TipTap-aware configuration (allows `'unsafe-inline'` for styles).

### Request Timeouts (Added)

All web service routes have timeouts (5-30s). No long-lived HTTP requests.

## 5. Scalability

### Concurrent Exports

The two-service architecture with pg-boss handles this naturally:
- Worker `teamSize: 2` processes 2 jobs concurrently
- Additional jobs queue in pg-boss
- Worker can be horizontally scaled (add more replicas)
- No sticky sessions, no shared memory

### Media Budget

**Added**: 200MB total media per export to prevent storage abuse.

## 6. Disaster Recovery

### Deployment Strategy (Added)

1. Deploy new app as separate Railway service
2. Run both in parallel for 1 week
3. Swap DNS when confident (< 5 min recovery)
4. Keep old service as hot standby for 2 weeks

### Database Safety

All migrations must be forward-compatible with old app (additive only, never rename/drop during transition).

## 7. Guardrails (Added)

- Bundle size limits that fail CI
- Graceful shutdown (stop accepting connections, drain, then exit)
- JSON body limit reduced from 50MB to 10MB (images go to R2)
- API response time SLAs for alerting

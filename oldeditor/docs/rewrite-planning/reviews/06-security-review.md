# Security Engineer Review

## Summary

Comprehensive security review identifying XSS vectors, authentication gaps, API vulnerabilities, and supply chain concerns. Found critical issues that were incorporated into the plan.

## 1. XSS Attack Surface (20+ Vectors)

### Complete Map of dangerouslySetInnerHTML Sites

| File | Sanitized? | Content Source |
|------|-----------|----------------|
| AboutSection.tsx | **NO** | TipTap rich text |
| InfoSection.tsx | **NO** | TipTap rich text |
| HighlightsSection.tsx (x2) | **NO** | TipTap rich text |
| PricingSection.tsx | **NO** | Feature strings |
| TestimonialsSection.tsx | **NO** | Quote text |
| BlogPostContent.tsx | **NO** | parseMarkdown output |
| useSectionRendering.tsx | **NO** | parseSimpleMarkdown |
| SectionPageContent.tsx | **NO** | parseSimpleMarkdown |
| SectionPagePreview.tsx | **NO** | parseSimpleMarkdown |
| HalfWidthRow.tsx | **NO** | parseSimpleMarkdown |
| SectionPage.tsx | **NO** | parseSimpleMarkdown |
| HtmlBlockSection.tsx | **YES** | DOMPurify with allowlist |
| ScriptSection.tsx | **INTENTIONALLY UNSAFE** | Arbitrary scripts |
| ShortcodeSection.tsx | **INTENTIONALLY UNSAFE** | Arbitrary scripts |

### Critical Findings

1. **`parseMarkdown` has HTML bypass**: If content contains HTML tags, the function returns it raw — skipping all escaping. Blog posts with `<script>` tags execute arbitrary JS.

2. **`parseSimpleMarkdown` allows `javascript:` URIs**: Link regex doesn't validate URL scheme. `[click](javascript:alert(1))` produces a clickable XSS link.

3. **HtmlBlockSection DOMPurify allows `style` attribute**: Permits CSS injection (phishing overlays via `position:fixed`).

### Solution (Added to Plan)

Three-tier `SafeHtml` system:
- **`sanitizeStrict()`**: For user-generated rich text. Blocks `style`, `id`, `class`, `javascript:` URIs.
- **`sanitizePermissive()`**: For admin HTML blocks. Current HtmlBlockSection allowlist.
- **Raw (no sanitization)**: For Script/Shortcode sections only. Admin-only, with visible warnings.

## 2. Authentication & Authorization

### CRITICAL: Complete IDOR Exposure

The `requireAuth` middleware sets `req.user` but **no downstream handler checks ownership**:

- `/api/upload-url`: Any authenticated user can generate upload URLs for any page
- `/api/delete-media`: Any authenticated user can delete any user's media
- `/api/cleanup-page-media`: Any authenticated user can wipe media for any page
- `/api/generate-webapp`: No check that user owns the page data
- `/api/github-push`: Pushes to whatever repo is specified
- `/api/export-files/:exportId`: Any user who guesses a UUID can download another's export

### Solution (Added to Plan)

`authorizeOwnership` middleware that queries Supabase to verify `req.user.id` owns the `pageId`. Export cache keyed by `(userId, exportId)` in the new architecture.

## 3. API Security

### Form Endpoint: Email Relay Vector

`/api/submit-form` is completely public with zero rate limiting. The `notificationEmail` field comes from the untrusted client body — an attacker can use the server as an email relay, getting the Resend account suspended.

### Solutions (Added to Plan)
- Rate limiting: 5/min per IP
- Validate `notificationEmail` against page's stored configuration, not client input
- Server-side CAPTCHA or proof-of-work

### File Upload Gaps

`generateUploadUrl` accepts any `contentType` and `filename` with no validation:
- No content-type allowlist
- No filename sanitization
- No file size constraint on presigned URL

### SSRF in Media Embedder

`isHttpsUrl` only checks URL prefix. Allows SSRF to cloud metadata endpoints and internal services. **Fixed**: blocklist for private IPs, localhost, and metadata endpoints.

## 4. GitHub Integration

- **Repos created as public by default** (`private: false`) — data leak risk. **Fixed**: default to private.
- **No user-to-repo authorization** — one user could overwrite another's site. **Fixed**: ownership check + credential isolation in two-service architecture.
- **Installation token not minimally scoped**. **Fixed**: request `contents:write` only, scoped to target repo.

## 5. Missing Security Infrastructure

### No CSP Headers

Zero Content-Security-Policy headers anywhere. **Added**: helmet middleware with TipTap-aware CSP configuration.

### No Security Headers

No X-Frame-Options, X-Content-Type-Options, or Strict-Transport-Security. **Added**: full helmet configuration.

### No CORS

Server accepts requests from any origin. **Added**: CORS allowlist with separate permissive policy for form submission endpoint.

## 6. Security Guardrails (15 ESLint Rules)

1. `no-eval`
2. `no-implied-eval`
3. `@typescript-eslint/no-explicit-any`
4. `@typescript-eslint/no-unsafe-assignment`
5. `@typescript-eslint/no-unsafe-member-access`
6. Custom: ban `dangerouslySetInnerHTML` except via SafeHtml
7. Custom: ban `innerHTML` assignment
8. `no-restricted-imports` for dompurify (force through `lib/sanitize.ts`)
9. `no-restricted-globals` for `fetch` in server code (force SSRF-safe wrapper)
10. Custom: ban `as` assertions on `req.body`
11. `react/no-danger` with SafeHtml allowlist
12. `security/detect-non-literal-regexp` (ReDoS prevention)
13. `security/detect-object-injection` (prototype pollution)
14. `security/detect-possible-timing-attacks`
15. `no-restricted-properties` for `process.env` in client code

## 7. PR Security Checklist (Added to Plan)

1. New `dangerouslySetInnerHTML`? Must use SafeHtml.
2. New API endpoint? Must have auth + authorization + rate limiting.
3. User input? Must validate with Zod `.strict()`.
4. Server-side URL fetch? Must validate against SSRF blocklist.
5. Logged user data? Must redact PII.
6. New dependencies? Must be audited.
7. Auth/authorization changes? Requires second reviewer.
8. File uploads? Must validate content type, size, and filename.

## 8. Data Protection

- PII in logs needs redaction (emails logged in current server)
- Form submission data is transient (good for GDPR) but stored in Resend's logs
- Add HSTS header to enforce HTTPS
- Document legal basis for each data processing activity

# Deep Repository Audit (round 4) — 2026-09-15

- **Base SHA (pinned):** `c5c9711ce0ab94418e37728a33d6090b907edc46` (`main`, all of #460–#467 merged).
- **Method:** fresh-eyes 6-lane audit (A–F) + coordinator refutation. Each lane also scrutinized the recently-merged audit fixes for regressions. Lane D re-ran on Sonnet after an Opus session rate-limit interrupted the first attempt.
- **Exclusions:** CSP (deliberate non-goal); save-conflict/optimistic-concurrency (load/save rebuild).
- **Ground truth:** typecheck ✅, madge ✅ no cycles, graph ✅ green (0 stale), 36 migrations, 39 `as any` / 0 `@ts-ignore`. Suite not executed (static run).

---

## 1. Verdict

**No CRITICAL and no HIGH code defect.** After three rounds of remediation the codebase is genuinely healthy: every recently-merged fix — favicon `readContained`/allowlist, single-pass `generateServerJs`, the CSR-shell JSON-LD alignment, transcode streaming, the auth negative-cache/LRU, env-driven rate limit, and the **`20260915130000` authz-hardening migration** — was re-examined adversarially and **holds up with no regression**. Tenant isolation is sound; the DEFINER-oracle closure and RLS repoint are correct. What round 4 adds is a short MEDIUM/LOW tail, two threads of which are **loose ends from my own remediation**: one `withAlpha` call site was missed, and the `search_path`/`pg_temp` hardening wasn't swept across all DEFINER predicates. Two HIGH-severity items are pure **doc drift** the recent migrations introduced.

---

## 2. Findings

### [CRITICAL] none · [HIGH code] none

### [MEDIUM]

**M-1. Missed `withAlpha` migration site → invalid CSS drops the footer social-icon background on the default theme.** `src/lib/public/color-contrast.ts:73`.
`iconBg: explicit ? \`${explicit}26\` : isDark ? "rgba(255,255,255,0.14)" : \`${primary}26\``. `primary` arrives already `toCSS`-wrapped (`PageChrome.tsx:134` passes `toCSS(colors.primary)`), so for any page with an uncustomized `color_primary` (SDC default `"222 90% 53%"`, a bare HSL triplet) this yields `"hsl(222 90% 53%)26"` — CSSOM-invalid → the icon-badge background silently drops on light-footer pages. This is exactly the failure `withAlpha` was created to fix (round-3); ~16 sites were migrated, this one was overlooked. **Verified** against source. Cosmetic (no crash/data loss), prod + export. **Fix:** `withAlpha(explicit ?? primary, 15)` (0x26 ≈ 15%).

**M-2. `deleteMediaObjects` may under-report deletions on Cloudflare R2.** `server/shared/r2-media.ts:537-560` (regression from #461/#467). The change returns `response.Deleted?.length`, which assumes AWS-verbose `DeleteObjects` semantics; R2's S3 layer may not populate `Deleted` on success, so an admin cleanup that fully succeeded can report `{ deleted: 0 }` (`media.ts:213,:372`) → looks failed, prompts retries. **Theoretical** (can't exercise live R2). **Fix:** `deleted = batch.length - (response.Errors?.length ?? 0)` — correct under both S3 and R2, keeps the never-overstate intent + `Errors` logging.

**M-3. `search_path` hardening not swept to `user_can_edit_page` + 3 sibling DEFINER RPCs.** `20260609000000_admin_full_page_access.sql:56` (`user_can_edit_page`), `20260911040000:29` (`add_collaborator`), `20260611000000:24,58` (`transfer_page_ownership`/`get_page_owner_email`). These are `SECURITY DEFINER SET search_path = public` (no `pg_temp`) and reference `pages_v2`/`page_collaborators` unqualified — the exact issue `20260916000000` fixed for `has_role`/`is_admin` but didn't extend to the write-authz gate. A temp-table `search_path` injection *could* bypass `user_can_edit_page`. **Not prod-reachable** — PostgREST exposes no DDL surface (client can't `CREATE TEMP TABLE`), and the worker calls it under `service_role`; the read-gate `user_can_access_page` already has `pg_temp`. Defense-in-depth. **Fix:** a migration re-declaring each with `SET search_path = public, pg_temp` (logic unchanged), `user_can_edit_page` first.

**M-4. Footer copyright year computed at render → stale in exported HTML + a real SSR/hydration mismatch.** `src/components/public/FooterSection.tsx:246` (`© {new Date().getFullYear()} …`). The only non-effect `new Date()` in the public render path. A site prerendered in year N and loaded in N+1 bakes "© N" but hydrates "© N+1" (React 19 silently patches the single text node → MEDIUM not HIGH) and shows a stale year to crawlers/no-JS until republish. Export-only. **Fix:** move the year into a client effect (default to build-time year) or add `suppressHydrationWarning`.

### [AI READABILITY — doc drift] (Lane F rated these HIGH-impact)

- **R-1.** `supabase/README.md:267-269` "Related" list names closed findings (A-19/A-21/A-22 — A-22 closed by `20260915130000`) as open and points at a non-existent "Production readiness" heading in `improvement-plan.md`. Fix: repoint to "Deployment checks requiring operator evidence", keep only A-29/A-30/A-33.
- **R-2.** `docs/recovery-and-release.md:97` calls `password_hash` a "deprecated field preserved for recovery", but `20260916000000:29` **dropped the column** — a DR operator following the runbook hits column-does-not-exist. Fix: split the sentence (`custom_domain`/`custom_head_html` remain; `password_hash` was dropped).
- **R-3 (readability).** `20260916000000:3-6` header comment claims the predicates "stay world-executable to authenticated" — false after the `20260915130000` REVOKE (behaviorally harmless; ACL preserved on `CREATE OR REPLACE`). Fix the comment.
- **R-4 (readability).** `docs/page-routing-rules.md:3` "newest migration" is now ambiguous (later migrations `REVOKE` on the trigger without defining it). Fix: "newest migration that *defines* it".

### [LOW]
- A: `formatFieldValue` `file` branch unreachable under the request schema (`html-utils.ts:51-58`); `request-id.ts:16-18` comment claims a charset check that doesn't exist.
- B: `data:`-URI favicon bypasses `MAX_FAVICON_BYTES` (`favicon-asset.ts:107`); `generateLlmsTxt` uses raw vs `normalizeSiteBaseUrl`'d `canonical_url` (`scaffold.ts:779`); ffmpeg stderr can trip `maxBuffer` ENOBUFS (`transcode-video.ts:173`); `generate-image-variants` handler indentation (`index.ts:381`).
- C: collaborators `reload()` has no `.catch` → silent stale list, no retry (`use-collaborators.ts:34`); undo-to-saved marks the store dirty while `unsavedCount()` reads 0 (`editor-store.ts:488`).

---

## 3. Regression check on the merged fixes (all clear)
Favicon traversal guard (readContained + allowlist, `%2e%2e`/backslash/absolute-diskPath all contained), single-pass marker substitution (function-replacer, no re-scan hijack), JSON-LD alignment, transcode streaming, auth negative-cache/LRU, env rate limit, `20260915130000` authz repoint + oracle closure, check-repo scoping, error-handler `expose` gate — **all re-verified sound, no regression.** The only fix-derived issues are the *incomplete* ones (M-1 missed site, M-3 incomplete sweep) and one *new* correctness edge (M-2).

## 4. Prioritization
- **[CRITICAL]/[HIGH code]** — none.
- **[MEDIUM]** — M-1 footer-icon `withAlpha` miss · M-2 R2 delete-count · M-3 `search_path` sweep (DiD) · M-4 footer-year hydration.
- **[DOC HIGH-impact]** — R-1 README Related list · R-2 recovery-runbook `password_hash`.
- **[LOW/READABILITY]** — the rest (R-3, R-4, A/B/C LOWs).

*Lane notes: `.context/analysis/deep-audit-lanes-4/`. Prior rounds: `2026-09-10-deep-audit.md`, `2026-09-15-deep-audit.md`, `2026-09-15-deep-audit-round3.md`.*

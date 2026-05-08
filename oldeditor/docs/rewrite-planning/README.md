# The New Editor — Planning Documentation

This folder contains the planning documentation for the full rewrite of the Social Dance Central website creator.

## Documents

| Document | Description |
|----------|-------------|
| [REWRITE-PLAN.md](./REWRITE-PLAN.md) | The master rewrite plan (10 phases, guardrails, anti-patterns, verification) |
| [DATABASE-SCHEMA.md](./DATABASE-SCHEMA.md) | New normalized Postgres schema (9 tables, RLS, get_full_page/import_full_page RPCs) |
| [reviews/](./reviews/) | Stakeholder reviews that informed the plan |

## Reviews

The plan was reviewed by 6 specialized perspectives before being finalized:

| Reviewer | Focus | Key Contributions |
|----------|-------|-------------------|
| [CEO](./reviews/01-ceo-review.md) | Business risk, ROI, timeline | Kill criteria, hybrid approach (backportable phases), realistic timeline (3-4 months) |
| [CTO](./reviews/02-cto-review.md) | Tech stack, architecture | Zustand justification, zundo partialize, worker_threads (later upgraded to two-service), CI pipeline, Sentry |
| [Lead Architect](./reviews/03-architect-review.md) | Code patterns, type design | Two-layer type system, portal-into-iframe preservation, 15 anti-patterns, naming conventions |
| [Infrastructure](./reviews/04-infra-review.md) | Deploy, monitoring, performance | Rate limiting config, CORS, CSP headers, bundle budgets, graceful shutdown, request timeouts |
| [UX / Customer Support](./reviews/05-ux-review.md) | User impact, feature parity | 60+ feature checklist, 5 missing components found, beforeunload protection, accessibility requirements |
| [Security Engineer](./reviews/06-security-review.md) | Vulnerabilities, hardening | Mapped 20+ XSS vectors, IDOR exposure, SafeHtml 3-tier system, SSRF protection, 15 ESLint security rules |

## Architectural Decision Records

| Decision | Document |
|----------|----------|
| Export Pipeline: Two-Service Architecture | [EXPORT-PIPELINE-ADR.md](./EXPORT-PIPELINE-ADR.md) |
| Database: Normalized Schema from Scratch | [DATABASE-SCHEMA.md](./DATABASE-SCHEMA.md) |

## How to Use This Folder

- **Starting work?** Read `REWRITE-PLAN.md` — it's the single source of truth for what to build and how.
- **Need context on a decision?** Check the relevant review or ADR.
- **Tracking progress?** Each phase in the plan has a checkpoint. Mark them off as you go.
- **Something changed?** Update `REWRITE-PLAN.md` and note the change with a date.

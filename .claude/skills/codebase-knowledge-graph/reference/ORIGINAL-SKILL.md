---
name: codebase-knowledge-graph
description: Build a "Codebase Wikipedia" and machine-readable semantic knowledge graph (JSON nodes/edges) for any repository, plus a handoff guide so other LLMs (Claude Sonnet, Opus, Codex, etc.) can query the graph, trace execution paths, and refactor safely. Use this skill whenever the user asks to map, graph, document, or "wiki-fy" a codebase; asks for an architectural overview, dependency graph, module map, onboarding docs, or technical-debt audit; wants codebase context prepared for another AI/LLM/agent; or mentions "knowledge graph", "semantic graph", "codebase wikipedia", "code map", or "handoff". Trigger even if they only ask for one phase (e.g. just an architecture review or just a dependency JSON) — the phases share the same pipeline. Also use it when the user wants per-file context blocks, per-file "system prompts", CLAUDE.md-style briefs for each module, or pre-edit instructions generated for every file.
---

# Codebase Knowledge Graph & Wikipedia Builder

Turn a repository into three artifacts that make it legible to humans and to other LLMs:

1. **INSIGHTS.md** — architectural evaluation (patterns, strengths, risks) + plain-English module wiki
2. **graph.json** — semantic node/edge graph of files, classes, functions, and API endpoints
3. **file-prompts/** — a system-prompt-style context block per file, the briefing an LLM loads before editing that file
4. **HANDOFF.md** — copy-paste instructions teaching another LLM to query the graph and refactor with it

Write all three into a `codebase-wiki/` directory at the repo root (or the output directory in sandboxed environments).

Accuracy rule for the whole skill: every claim in the wiki and every `purpose` field must come from code you actually read, not from a filename guess. When you infer, say so (`"confidence": "inferred"` on nodes; hedged language in prose). A wrong graph is worse than a sparse one — downstream LLMs will trust it blindly.

## Phase 0 — Inventory and bootstrap scan (always do this first)

1. Locate the repo root. If nothing was provided, ask for a path or upload before proceeding.
2. Get the lay of the land: list top-level directories, read the README, manifest files (`package.json`, `pyproject.toml`, `go.mod`, etc.), and any existing docs. Note languages, frameworks, entry points.
3. Run the bootstrap scanner (stdlib-only, no network needed):

   ```bash
   python3 scripts/scan_codebase.py /path/to/repo -o codebase-wiki/graph.json --stats
   ```

   It parses Python with `ast` (imports, classes, functions, methods, calls, inheritance, instantiation, module-level globals shared across files, route-decorated endpoints) and JS/TS with regex (imports/requires, exported functions/classes). Everything else becomes plain file nodes. It emits a draft graph in the schema from `references/graph-schema.md` and prints coverage stats.
4. Read the stats. They tell you what the scanner could NOT see (e.g. "0 call edges in JS files") — that is your to-do list for Phase 2 enrichment.

Why script-first: import/call/inheritance extraction is mechanical; doing it by reading files wastes context and invites hallucinated edges. Spend your reasoning budget on semantics, not string matching.

## Phase 1 — Architectural insights (INSIGHTS.md)

Read the code strategically, not exhaustively: entry points, the 10–20 highest-degree nodes from the scan (the scanner's `--stats` prints them), config/state modules, and anything the user flagged. For very large repos, sample each top-level package rather than every file.

Produce `codebase-wiki/INSIGHTS.md` with exactly these sections:

```markdown
# <Repo> — Architectural Insights
## 1. Architectural Overview      (design patterns, state management, data flow — with file paths as evidence)
## 2. Upsides                     (reusable modules, elegant abstractions, robust security/performance zones)
## 3. Downsides & Risks           (tech debt, circular deps, tight coupling, bottlenecks, undocumented side effects)
## 4. Codebase Wikipedia          (per-module: what it does in plain English; developer intent → actual execution)
```

Ground rules:
- Cite file paths for every claim ("God-object risk: `core/manager.py` is imported by 31 files").
- Circular dependencies: the validator detects import cycles for you (`validate_graph.py --cycles`); list each cycle found.
- In section 4, write for a smart newcomer: one short paragraph per major module — what it does, why it exists, what it touches. This section doubles as the human-readable index of the graph.

## Phase 2 — Semantic graph enrichment (graph.json)

The scanner gave you structure; you add meaning. Work through the draft graph and:

1. **Fill `purpose`** for every node the scanner left as `"(unscanned)"` or auto-generated, based on reading the code. One sentence, verb-first ("Validates JWTs and attaches user to request context").
2. **Verify and complete `shared_globals`** — the scanner catches Python cross-module globals; add config singletons, env vars, DB handles, caches it missed (especially in JS/TS).
3. **Add missing edges** the scanner can't derive: dynamic dispatch, dependency injection, event/pub-sub, ORM relations, JS/TS call edges, HTTP calls between services. Use `shares_data_with` for indirect coupling through state.
4. **Set `criticality` semantically**: high = breaking this edge breaks core flows or touches shared mutable state; medium = feature-level; low = dev/test/tooling. Overwrite the scanner's heuristics where wrong.
5. **Mark endpoint nodes** (`type: "api_endpoint"`) the regexes missed (GraphQL resolvers, gRPC handlers, CLI commands count too).

Then validate — never ship an unvalidated graph:

```bash
python3 scripts/validate_graph.py codebase-wiki/graph.json --cycles
```

Fix every error (dangling edge endpoints, duplicate ids, bad enum values). Warnings are judgment calls.

Completeness without truncation: the graph must include every scanned node and edge. If the JSON would be too large to hand off in one message (roughly >2 MB or >5k nodes), shard it: `graph.index.json` + `graph.part-NN.json` per top-level package, format specified in `references/graph-schema.md`. Never silently drop nodes to fit; shard instead.

Schema details, id conventions, and the sharding format: read `references/graph-schema.md` before editing the JSON by hand.

## Phase 2.5 — Per-file context prompts (file-prompts/)

Each file node gets its own system-prompt-style context block: tagged sections and imperative directives an LLM should receive before editing that file. Generate the skeletons from the *enriched* graph, so they inherit corrected purposes and criticalities:

```bash
python3 scripts/generate_file_prompts.py codebase-wiki/graph.json -o codebase-wiki/file-prompts
```

The generator auto-fills everything the graph knows: owned symbols, dependencies, dependents, shared state, endpoints, a computed `blast_radius`, and a default change protocol. Then complete every `[FILL: ...]` section from reading the actual file — invariants an editor must not break, danger zones, and the exact test commands ("NO TESTS COVER THIS FILE" is valid, load-bearing content). Section semantics, enrichment rules, and style are in `references/file-prompt-template.md`. Work highest-`blast_radius` files first; on big repos, `--min-degree N` limits output to connected files.

## Phase 3 — Interoperability handoff (HANDOFF.md)

Create `codebase-wiki/HANDOFF.md` from the template in `references/handoff-prompts.md`. It contains:
- A paste-ready system prompt telling the receiving LLM what the graph is and how to load it (including sharded form)
- A query cookbook: look up a node, list neighbors, trace an execution path (BFS over `calls`/`imports` edges), impact analysis (reverse edges), find shared-state coupling
- A refactor protocol: before changing node X, enumerate inbound high-criticality edges, check `shared_globals` overlap, list affected endpoints, and only then propose the diff
- Instructions to attach the relevant `file-prompts/*.prompt.md` blocks whenever a task touches specific files

Fill the template's placeholders (repo name, entry points, shard list, known hotspots from Phase 1) — do not hand over the template raw.

## Wrap-up

Deliver `codebase-wiki/` containing `INSIGHTS.md`, `graph.json` (or shards + index), `file-prompts/`, and `HANDOFF.md`. Summarize in chat: node/edge counts by type, top 5 riskiest findings, and the one-line instruction for using HANDOFF.md with another model. Offer to also emit a trimmed `CLAUDE.md` distilled from INSIGHTS.md if the repo lacks one — the graph pipeline already surfaced everything it needs.

## Scaling and edge cases

- **Huge monorepos**: run the scanner per top-level package (`--include pkg/`), shard outputs, and write one Wikipedia section per package.
- **Languages the scanner skims** (Go, Rust, Java, Ruby...): you still get file nodes; build class/function nodes and edges yourself for the modules that matter most, and say in INSIGHTS.md which packages are graph-complete vs. file-level only.
- **Generated/vendored code**: excluded by default (see `--skip-dirs`); mention the exclusion list in INSIGHTS.md so nobody thinks it was missed.
- **Secrets**: never copy secret values into `purpose`, `shared_globals`, or the wiki; refer to them by name only (`AWS_SECRET_KEY (env)`).

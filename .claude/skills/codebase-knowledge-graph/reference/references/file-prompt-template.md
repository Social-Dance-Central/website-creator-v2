# Per-File Context Prompts (Phase 2.5)

Every file node gets a "system-prompt-style" context block: the instructions
an LLM should receive *before* editing that file. The format uses tagged
sections and imperative directives — the same conventions that make large
system prompts parseable — but every line is generated from this codebase's
graph and code. Never copy content from any actual model's system prompt into
these files; the format is the borrowed part, not the text.

## Generation
```bash
python3 scripts/generate_file_prompts.py codebase-wiki/graph.json -o codebase-wiki/file-prompts
```
The script auto-fills everything derivable from the graph: `<owns>`,
`<depends_on>`, `<depended_on_by>`, `<shared_state>`, `<endpoints>`, the
`blast_radius` attribute, and a default `<change_protocol>`. For big repos,
`--min-degree N` limits output to connected files.

## Enrichment (required — a prompt with [FILL] markers is not done)
Open each generated `.prompt.md` and complete, from reading the actual file:

- `<purpose>` — one plain-English paragraph if the scanner only had a
  docstring line or nothing.
- `<invariants_and_conventions>` — the rules an editor must not break:
  naming schemes, error-handling patterns, ordering constraints, typing
  discipline, protocol contracts. Concrete and verifiable, e.g. "All public
  functions return Result[T]; never raise across this module boundary."
- `<danger_zones>` — fragile logic, hidden side effects, concurrency or
  ordering hazards, performance-sensitive paths. Cite line ranges.
- `<testing>` — the exact commands and test files that verify a change to
  this file. If none exist, write "NO TESTS COVER THIS FILE" — that is
  load-bearing information for the next LLM.
- Adjust `<change_protocol>` where the default is wrong for this file
  (e.g. generated files: "do not hand-edit; regenerate via X").

Prioritize enrichment by `blast_radius="high"` files first; low-degree leaf
files can keep near-default prompts.

## Style rules for the content you write
- Imperative voice ("Run X before Y", "Never rename Z without...").
- Specific over general: name symbols, files, and commands.
- No secrets: refer to credentials by name only ("reads AWS_SECRET_KEY (env)").
- Short: a file prompt should stay under ~80 lines; it shares a context
  window with the actual diff work.

## Section semantics (for consumers)
`blast_radius` on the root tag: high = has high-criticality inbound edges or
5+ inbound edges; medium = any inbound edges; low = leaf. `<depended_on_by>`
is the file's blast radius spelled out — a receiving LLM must read the high-
criticality entries before editing. `<shared_state>` names cross-file mutable
state; any edit touching those names triggers the shares_data_with audit in
HANDOFF.md's refactor protocol.

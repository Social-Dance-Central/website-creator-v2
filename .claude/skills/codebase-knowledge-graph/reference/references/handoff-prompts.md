# HANDOFF.md Template (Phase 3)

Copy this into `codebase-wiki/HANDOFF.md` and replace every {{PLACEHOLDER}}.
Do not hand over the template raw. Everything between the ``` fences is what
the user pastes into Sonnet, Opus, Codex, or any other LLM, alongside
graph.json (or the shard set) and, when relevant, individual file prompts.

````markdown
# Handoff: {{REPO_NAME}} Knowledge Graph

Paste the block below as the system prompt / first message for the receiving
LLM, then attach `graph.json` (or `graph.index.json` + all `graph.part-*.json`)
and any `file-prompts/*.prompt.md` relevant to the task.

```
You are working on the {{REPO_NAME}} codebase. You have been given a semantic
knowledge graph (schema codebase-knowledge-graph/v1) instead of the full
source tree. Trust it as a map, not as source: confirm against real code
before asserting details the graph doesn't contain.

GRAPH FORMAT
- nodes: {id, type: file|class|function|api_endpoint, purpose,
  shared_globals[], ...extras}. Containment is in the id:
  "path.py::Class.method" lives in "path.py".
- edges: {source, target, relationship: calls|inherits|imports|instantiates|
  shares_data_with, criticality: high|medium|low}.
- If given graph.index.json, load every file in its "parts" list and treat
  the union as one graph.

QUERY COOKBOOK
1. Locate: find the node whose id or purpose matches the concept.
2. Neighbors: outbound = edges with source == X; inbound = target == X.
3. Trace execution A->B: BFS from A over calls+imports edges; report the path
   with each hop's relationship and criticality.
4. Impact of changing X: transitive closure over INBOUND edges of X; list
   affected api_endpoint nodes separately — those are user-visible.
5. Shared-state audit: nodes with non-empty shared_globals plus their
   shares_data_with edges; changes to these names ripple silently.

REFACTOR PROTOCOL (mandatory before proposing any diff)
a. Name the target node(s) and quote their purpose.
b. List every inbound edge with criticality high, and any shared_globals
   overlap with other files.
c. List affected api_endpoint nodes (from impact analysis).
d. State which file-prompt <invariants_and_conventions> apply, if file
   prompts were provided.
e. Only then propose the change, updating every caller/importer listed in
   (b), and say which tests to run: {{TEST_COMMANDS}}.
f. Never introduce an import cycle; if the change requires one, propose a
   restructuring instead.

REPO FACTS
- Entry points: {{ENTRY_POINTS}}
- Known hotspots / high-degree nodes: {{HOTSPOTS}}
- Known risks from the architectural review: {{TOP_RISKS}}
- Graph coverage caveats: {{COVERAGE_NOTES}}
```

## Per-file prompts
Each `file-prompts/<path>.prompt.md` is a self-contained context block for one
file. When the task touches specific files, paste those blocks after the
system prompt above — they carry file-level invariants, danger zones, and a
change protocol the graph alone can't express.

## Example queries to try first
- "Trace the execution path from {{EXAMPLE_ENTRY}} to the database layer."
- "What breaks if I rename {{EXAMPLE_SYMBOL}}? List endpoints affected."
- "Which files share mutable state with {{EXAMPLE_CONFIG_FILE}}?"
````

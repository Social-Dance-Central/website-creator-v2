# Graph Schema Reference (codebase-knowledge-graph/v1)

The core schema is intentionally minimal so any LLM can parse it. Extra fields
are additive; consumers must ignore fields they don't recognize.

## Top level
```json
{
  "schema": "codebase-knowledge-graph/v1",
  "generated_by": "...",
  "root": "/abs/path/scanned",
  "stats": { "...": "coverage info, top-degree nodes, external packages" },
  "nodes": [ ... ],
  "edges": [ ... ]
}
```

## Node (required fields)
```json
{
  "id": "src/auth/service.py::AuthService.login",
  "type": "file | class | function | api_endpoint",
  "purpose": "One sentence, verb-first, from reading the code.",
  "shared_globals": ["SETTINGS", "FEATURE_FLAGS"]
}
```

Optional additive fields the scanner emits: `language`, `parent` (containing
file or class node id), `line`, `exported` (JS), `confidence`
(`docstring` = purpose came from the code's own docstring; `heuristic` =
scanner guess; enrichment should set `verified` after reading the code, or
`inferred` when reasoning from context without full certainty).

### ID conventions
Containment is encoded in the id, not in edges, so the edge enum stays purely
semantic: `path/to/file.py` for files, `path/to/file.py::Name` for top-level
defs, `path/to/file.py::Class.method` for methods. Ids are stable across
regenerations as long as paths and names don't change.

## Edge (required fields)
```json
{
  "source": "node_id_A",
  "target": "node_id_B",
  "relationship": "calls | inherits | imports | instantiates | shares_data_with",
  "criticality": "high | medium | low"
}
```

`shares_data_with` covers indirect coupling through shared state: module
globals, config singletons, caches, DB handles, env vars, event buses.

### Criticality rubric
high = breaking this edge breaks core user flows, or the edge involves shared
mutable state or inheritance; medium = feature-level dependency; low =
dev/test/tooling or incidental. Scanner defaults (inherits/shares = high,
imports/calls/instantiates = medium) are heuristics — overwrite them during
enrichment wherever the semantics say otherwise.

## Sharding format (large graphs)
When a single JSON would exceed ~2 MB or ~5k nodes, split by top-level
package. Never drop nodes to fit; shard instead.

`graph.index.json`:
```json
{
  "schema": "codebase-knowledge-graph/v1-sharded",
  "parts": ["graph.part-01.json", "graph.part-02.json"],
  "part_scopes": {"graph.part-01.json": "backend/", "graph.part-02.json": "frontend/"}
}
```
Each part is a full `{nodes, edges}` object; edges crossing shards live in the
part containing their source node. `validate_graph.py` accepts the index file
directly and validates the merged whole.

## Consumption cheatsheet (for the receiving LLM)
- Node lookup: index `nodes` by `id`.
- Neighbors of X: edges where `source == X` (outbound) or `target == X` (inbound).
- Execution trace A→B: BFS over `calls` + `imports` edges from A until B.
- Impact analysis of X: transitive closure over *inbound* edges of X.
- Coupling hotspots: nodes with non-empty `shared_globals`, joined via
  `shares_data_with` edges.

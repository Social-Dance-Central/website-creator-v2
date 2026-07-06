#!/usr/bin/env python3
"""Generate a system-prompt-style context block for every file node in the graph.

Each output is a paste-ready prompt an LLM should receive before editing that
file: purpose, owned symbols, dependencies, dependents (blast radius), shared
state, endpoints, and a change protocol. Graph-derivable sections are filled
automatically; semantic sections carry [FILL: ...] markers for enrichment.

Usage:
  python3 generate_file_prompts.py codebase-wiki/graph.json -o codebase-wiki/file-prompts
"""
import argparse
import json
from collections import defaultdict
from pathlib import Path

TEMPLATE = """<file_context path="{path}" language="{language}" blast_radius="{blast}">

<purpose>
{purpose}
</purpose>

<owns>
{owns}
</owns>

<depends_on>
{depends_on}
</depends_on>

<depended_on_by>
<!-- Everything below breaks if this file's contracts change. -->
{depended_on_by}
</depended_on_by>

<shared_state>
{shared_state}
</shared_state>

<endpoints>
{endpoints}
</endpoints>

<invariants_and_conventions>
[FILL: rules an editor must not break — naming, typing, error-handling,
ordering, or protocol invariants observed in this file]
</invariants_and_conventions>

<danger_zones>
[FILL: fragile logic, hidden side effects, concurrency or ordering hazards,
performance-sensitive paths in this file]
</danger_zones>

<testing>
[FILL: exact commands and test files that verify changes to this file]
</testing>

<change_protocol>
Before editing this file, read every node listed in <depended_on_by> with
criticality high. Do not rename or change the signature of exported symbols
without updating all inbound `calls`/`imports` edges shown above. Any change
touching names in <shared_state> requires re-checking every file that shares
them. After editing, run the commands in <testing> and confirm the endpoints
in <endpoints> still respond. If a change would add an import cycle, stop and
propose a restructuring instead.
</change_protocol>

</file_context>
"""


def fmt(items, empty="(none detected)"):
    return "\n".join(items) if items else empty


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("graph", type=Path)
    ap.add_argument("-o", "--outdir", type=Path, default=Path("file-prompts"))
    ap.add_argument("--min-degree", type=int, default=0,
                    help="Only emit prompts for files with total degree >= N.")
    args = ap.parse_args()

    data = json.loads(args.graph.read_text())
    nodes = {n["id"]: n for n in data["nodes"]}
    children = defaultdict(list)
    inbound = defaultdict(list)
    outbound = defaultdict(list)

    def owner_file(nid):
        return nid.split("::")[0]

    for n in data["nodes"]:
        if "::" in n["id"]:
            children[owner_file(n["id"])].append(n)

    for e in data["edges"]:
        sfile, tfile = owner_file(e["source"]), owner_file(e["target"])
        if sfile != tfile:
            outbound[sfile].append(e)
            inbound[tfile].append(e)

    args.outdir.mkdir(parents=True, exist_ok=True)
    crit_rank = {"high": 0, "medium": 1, "low": 2}
    written = 0

    for nid, n in sorted(nodes.items()):
        if n["type"] != "file" or "::" in nid:
            continue
        degree = len(inbound[nid]) + len(outbound[nid])
        if degree < args.min_degree:
            continue

        owns = []
        for c in sorted(children[nid], key=lambda c: c.get("line", 0)):
            tag = {"class": "class", "api_endpoint": "endpoint"}.get(c["type"], "fn")
            owns.append(f"- [{tag}] {c['id'].split('::', 1)[1]} — {c['purpose']}")

        def edge_lines(edges, direction):
            lines, seen = [], set()
            for e in sorted(edges, key=lambda e: (crit_rank[e["criticality"]], e["relationship"])):
                other = e["target"] if direction == "out" else e["source"]
                key = (other, e["relationship"])
                if key in seen:
                    continue
                seen.add(key)
                arrow = "->" if direction == "out" else "<-"
                lines.append(f"- {arrow} {other} ({e['relationship']}, {e['criticality']})")
            return lines[:40]

        shared = list(n.get("shared_globals", []))
        for c in children[nid]:
            for gname in c.get("shared_globals", []):
                if gname not in shared:
                    shared.append(gname)

        endpoints = [f"- {c['id'].split('::', 1)[1]} — {c['purpose']}"
                     for c in children[nid] if c["type"] == "api_endpoint"]

        purpose = n["purpose"]
        if purpose in ("(unscanned)", ""):
            purpose = "[FILL: one-paragraph plain-English purpose of this file]"

        high_inbound = sum(1 for e in inbound[nid] if e["criticality"] == "high")
        blast = "high" if high_inbound or len(inbound[nid]) >= 5 else \
                ("medium" if inbound[nid] else "low")

        text = TEMPLATE.format(
            path=nid,
            language=n.get("language", "unknown"),
            blast=blast,
            purpose=purpose,
            owns=fmt(owns),
            depends_on=fmt(edge_lines(outbound[nid], "out")),
            depended_on_by=fmt(edge_lines(inbound[nid], "in")),
            shared_state=fmt([f"- {s}" for s in shared],
                             "(no shared mutable state detected)"),
            endpoints=fmt(endpoints, "(no API endpoints in this file)"),
        )
        out = args.outdir / (nid.replace("/", "__") + ".prompt.md")
        out.write_text(text)
        written += 1

    print(f"wrote {written} file prompt(s) to {args.outdir}/")
    print("Sections marked [FILL: ...] require semantic enrichment — "
          "see SKILL.md Phase 2.5.")


if __name__ == "__main__":
    main()

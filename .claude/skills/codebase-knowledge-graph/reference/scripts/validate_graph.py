#!/usr/bin/env python3
"""Validate a knowledge graph JSON against the codebase-knowledge-graph schema.

Errors (exit 1): missing required fields, duplicate ids, dangling edge
endpoints, invalid enum values. Warnings: unfilled purposes, isolated nodes.
--cycles additionally reports import cycles among file nodes.
"""
import argparse
import json
import sys
from collections import defaultdict

NODE_TYPES = {"file", "class", "function", "api_endpoint"}
RELATIONSHIPS = {"calls", "inherits", "imports", "instantiates", "shares_data_with"}
CRITICALITY = {"high", "medium", "low"}


def find_cycles(adj):
    """Return a list of import cycles (each a list of node ids)."""
    WHITE, GRAY, BLACK = 0, 1, 2
    color, stack, cycles = defaultdict(int), [], []

    def dfs(u):
        color[u] = GRAY
        stack.append(u)
        for v in adj.get(u, ()):
            if color[v] == GRAY:
                cycles.append(stack[stack.index(v):] + [v])
            elif color[v] == WHITE:
                dfs(v)
        stack.pop()
        color[u] = BLACK

    for u in list(adj):
        if color[u] == WHITE:
            dfs(u)
    return cycles


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("graph", help="graph.json or graph.index.json")
    ap.add_argument("--cycles", action="store_true", help="Detect import cycles.")
    args = ap.parse_args()

    with open(args.graph) as f:
        data = json.load(f)

    # Sharded form: index file lists parts; merge them.
    if "parts" in data and "nodes" not in data:
        import os
        base = os.path.dirname(os.path.abspath(args.graph))
        nodes, edges = [], []
        for part in data["parts"]:
            with open(os.path.join(base, part)) as pf:
                pdata = json.load(pf)
            nodes.extend(pdata.get("nodes", []))
            edges.extend(pdata.get("edges", []))
        data = {"nodes": nodes, "edges": edges}

    errors, warnings = [], []
    ids = set()
    for i, n in enumerate(data.get("nodes", [])):
        for field in ("id", "type", "purpose", "shared_globals"):
            if field not in n:
                errors.append(f"node[{i}] missing '{field}'")
        nid = n.get("id")
        if nid in ids:
            errors.append(f"duplicate node id: {nid}")
        ids.add(nid)
        if n.get("type") not in NODE_TYPES:
            errors.append(f"node '{nid}': invalid type '{n.get('type')}'")
        if n.get("purpose") in ("", "(unscanned)", None):
            warnings.append(f"node '{nid}': purpose not filled in")

    referenced = set()
    imports_adj = defaultdict(list)
    for i, e in enumerate(data.get("edges", [])):
        for field in ("source", "target", "relationship", "criticality"):
            if field not in e:
                errors.append(f"edge[{i}] missing '{field}'")
        s, t = e.get("source"), e.get("target")
        if s not in ids:
            errors.append(f"edge[{i}]: dangling source '{s}'")
        if t not in ids:
            errors.append(f"edge[{i}]: dangling target '{t}'")
        if e.get("relationship") not in RELATIONSHIPS:
            errors.append(f"edge[{i}]: invalid relationship '{e.get('relationship')}'")
        if e.get("criticality") not in CRITICALITY:
            errors.append(f"edge[{i}]: invalid criticality '{e.get('criticality')}'")
        referenced.update((s, t))
        if e.get("relationship") == "imports":
            imports_adj[s].append(t)

    isolated = [n["id"] for n in data.get("nodes", [])
                if n.get("id") not in referenced and n.get("type") == "file"
                and "::" not in (n.get("id") or "")]
    if isolated:
        warnings.append(f"{len(isolated)} isolated file node(s), e.g. {isolated[:5]}")

    print(f"nodes: {len(data.get('nodes', []))}, edges: {len(data.get('edges', []))}")
    for w in warnings[:20]:
        print(f"WARN  {w}")
    if len(warnings) > 20:
        print(f"WARN  ... and {len(warnings) - 20} more warnings")
    for e in errors[:50]:
        print(f"ERROR {e}")

    if args.cycles:
        cycles = find_cycles(imports_adj)
        if cycles:
            print(f"\n{len(cycles)} import cycle(s) detected:")
            for c in cycles[:10]:
                print("  " + " -> ".join(c))
        else:
            print("\nno import cycles detected")

    if errors:
        sys.exit(1)
    print("OK" if not warnings else "OK (with warnings)")


if __name__ == "__main__":
    main()

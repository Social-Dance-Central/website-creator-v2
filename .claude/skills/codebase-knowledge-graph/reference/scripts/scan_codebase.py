#!/usr/bin/env python3
"""Bootstrap scanner: walk a repo, emit a draft semantic knowledge graph.

Stdlib only. Python parsed via ast (imports, defs, calls, inheritance,
instantiation, cross-module globals, route-decorated endpoints).
JS/TS parsed via regex (imports/requires, exported defs). Other files
become plain file nodes. Output schema: references/graph-schema.md.
"""
import argparse
import ast
import json
import re
import sys
from collections import Counter
from pathlib import Path

SKIP_DIRS = {".git", "node_modules", "__pycache__", ".venv", "venv", "env",
             "dist", "build", ".next", "target", "vendor", ".tox", ".mypy_cache",
             ".pytest_cache", "coverage", ".idea", ".vscode", "site-packages"}
PY_EXT = {".py"}
JS_EXT = {".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs"}
LANG_BY_EXT = {".py": "python", ".js": "javascript", ".jsx": "javascript",
               ".ts": "typescript", ".tsx": "typescript", ".mjs": "javascript",
               ".cjs": "javascript", ".go": "go", ".rs": "rust", ".java": "java",
               ".rb": "ruby", ".php": "php", ".c": "c", ".cpp": "cpp",
               ".cs": "csharp", ".swift": "swift", ".kt": "kotlin",
               ".sql": "sql", ".sh": "shell", ".md": "markdown",
               ".yml": "yaml", ".yaml": "yaml", ".json": "json", ".toml": "toml"}
ROUTE_DECOS = {"route", "get", "post", "put", "delete", "patch", "head",
               "options", "websocket"}
CRIT = {"imports": "medium", "calls": "medium", "instantiates": "medium",
        "inherits": "high", "shares_data_with": "high"}

JS_IMPORT_RE = re.compile(r"""(?:import\s+(?:[\w${},*\s]+\s+from\s+)?|require\s*\(\s*)['"]([^'"]+)['"]""")
JS_DEF_RE = re.compile(r"""^\s*(export\s+)?(?:default\s+)?(?:async\s+)?(function|class)\s+([A-Za-z_$][\w$]*)""", re.M)
JS_ARROW_RE = re.compile(r"""^\s*(export\s+)?const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(""", re.M)
JS_EXPORT_CONST_RE = re.compile(r"""^\s*export\s+const\s+([A-Za-z_$][\w$]*)\s*=""", re.M)


def rel_id(path: Path, root: Path) -> str:
    return path.relative_to(root).as_posix()


class Graph:
    def __init__(self):
        self.nodes = {}          # id -> node dict
        self.edges = {}          # (src, tgt, rel) -> criticality
        self.external = Counter()
        self.unresolved_imports = 0

    def add_node(self, nid, ntype, purpose="(unscanned)", **extra):
        if nid not in self.nodes:
            self.nodes[nid] = {"id": nid, "type": ntype, "purpose": purpose,
                               "shared_globals": []}
            self.nodes[nid].update(extra)
        return self.nodes[nid]

    def add_edge(self, src, tgt, rel, crit=None):
        if src == tgt or src not in self.nodes or tgt not in self.nodes:
            return
        key = (src, tgt, rel)
        crit = crit or CRIT.get(rel, "medium")
        order = {"low": 0, "medium": 1, "high": 2}
        if key not in self.edges or order[crit] > order[self.edges[key]]:
            self.edges[key] = crit

    def add_shared(self, nid, name):
        node = self.nodes.get(nid)
        if node is not None and name not in node["shared_globals"]:
            node["shared_globals"].append(name)

    def to_json(self, root, stats):
        return {
            "schema": "codebase-knowledge-graph/v1",
            "generated_by": "scan_codebase.py (bootstrap draft; enrich before handoff)",
            "root": str(root),
            "stats": stats,
            "nodes": sorted(self.nodes.values(), key=lambda n: n["id"]),
            "edges": [{"source": s, "target": t, "relationship": r, "criticality": c}
                      for (s, t, r), c in sorted(self.edges.items())],
        }


def resolve_module(module: str, level: int, file_path: Path, root: Path, py_files: dict):
    """Resolve a python module string to a scanned file id, else None."""
    parts = module.split(".") if module else []
    bases = []
    if level > 0:
        base = file_path.parent
        for _ in range(level - 1):
            base = base.parent
        bases.append(base)
    else:
        bases.extend([root, file_path.parent])
    for base in bases:
        cand = base.joinpath(*parts) if parts else base
        for p in (cand.with_suffix(".py"), cand / "__init__.py"):
            try:
                pid = rel_id(p, root)
            except ValueError:
                continue
            if pid in py_files:
                return pid
    return None


def first_doc_line(node):
    doc = ast.get_docstring(node)
    if doc:
        return doc.strip().splitlines()[0][:200]
    return None


def deco_endpoint(dec) -> bool:
    """True if a decorator looks like a web route (e.g. @app.route, @router.get)."""
    target = dec.func if isinstance(dec, ast.Call) else dec
    if isinstance(target, ast.Attribute):
        return target.attr in ROUTE_DECOS
    return False


def scan(root: Path, includes, extra_skips):
    g = Graph()
    skips = SKIP_DIRS | set(extra_skips or [])
    all_files = []
    for p in sorted(root.rglob("*")):
        if not p.is_file():
            continue
        rel = p.relative_to(root)
        if any(part in skips or part.startswith(".") for part in rel.parts):
            continue
        if includes and not any(rel.as_posix().startswith(i) for i in includes):
            continue
        all_files.append(p)

    py_files, js_files, py_trees = {}, {}, {}

    # ---- Pass 1: file nodes, parse python, collect defs/globals ------------
    py_defs, py_globals, py_methods = {}, {}, {}   # fid -> {name: (nid, kind)} / set / {class: {methods}}
    for p in all_files:
        fid = rel_id(p, root)
        lang = LANG_BY_EXT.get(p.suffix.lower(), p.suffix.lstrip(".") or "unknown")
        fnode = g.add_node(fid, "file", language=lang, confidence="heuristic")
        if p.suffix in PY_EXT:
            try:
                tree = ast.parse(p.read_text(encoding="utf-8", errors="replace"))
            except SyntaxError:
                fnode["purpose"] = "(unparseable python)"
                continue
            py_files[fid] = p
            py_trees[fid] = tree
            doc = first_doc_line(tree)
            if doc:
                fnode["purpose"], fnode["confidence"] = doc, "docstring"
            defs, gvars, methods = {}, set(), {}
            for st in tree.body:
                if isinstance(st, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    nid = f"{fid}::{st.name}"
                    ntype = "api_endpoint" if any(deco_endpoint(d) for d in st.decorator_list) else "function"
                    n = g.add_node(nid, ntype, parent=fid, language="python",
                                   line=st.lineno, confidence="heuristic")
                    d = first_doc_line(st)
                    if d:
                        n["purpose"], n["confidence"] = d, "docstring"
                    defs[st.name] = (nid, "function")
                elif isinstance(st, ast.ClassDef):
                    nid = f"{fid}::{st.name}"
                    n = g.add_node(nid, "class", parent=fid, language="python",
                                   line=st.lineno, confidence="heuristic")
                    d = first_doc_line(st)
                    if d:
                        n["purpose"], n["confidence"] = d, "docstring"
                    defs[st.name] = (nid, "class")
                    methods[st.name] = {}
                    for sub in st.body:
                        if isinstance(sub, (ast.FunctionDef, ast.AsyncFunctionDef)):
                            mid = f"{fid}::{st.name}.{sub.name}"
                            mtype = "api_endpoint" if any(deco_endpoint(d2) for d2 in sub.decorator_list) else "function"
                            m = g.add_node(mid, mtype, parent=nid, language="python",
                                           line=sub.lineno, confidence="heuristic")
                            md = first_doc_line(sub)
                            if md:
                                m["purpose"], m["confidence"] = md, "docstring"
                            methods[st.name][sub.name] = mid
                elif isinstance(st, ast.Assign):
                    for tgt in st.targets:
                        if isinstance(tgt, ast.Name):
                            gvars.add(tgt.id)
                elif isinstance(st, ast.AnnAssign) and isinstance(st.target, ast.Name):
                    gvars.add(st.target.id)
            py_defs[fid], py_globals[fid], py_methods[fid] = defs, gvars, methods
        elif p.suffix in JS_EXT:
            js_files[fid] = p

    # ---- Pass 2: python imports, edges, calls, inheritance -----------------
    for fid, tree in py_trees.items():
        p = py_files[fid]
        symbols = {}                       # local name -> (node_id, kind)
        for name, (nid, kind) in py_defs[fid].items():
            symbols[name] = (nid, kind)

        for st in ast.walk(tree):
            if isinstance(st, ast.Import):
                for alias in st.names:
                    tgt = resolve_module(alias.name, 0, p, root, py_files)
                    if tgt:
                        g.add_edge(fid, tgt, "imports")
                        symbols[alias.asname or alias.name.split(".")[0]] = (tgt, "module")
                    else:
                        g.external[alias.name.split(".")[0]] += 1
                        g.unresolved_imports += 1
            elif isinstance(st, ast.ImportFrom):
                tgt = resolve_module(st.module or "", st.level, p, root, py_files)
                if not tgt:
                    g.external[(st.module or ".").split(".")[0]] += 1
                    g.unresolved_imports += 1
                    continue
                g.add_edge(fid, tgt, "imports")
                for alias in st.names:
                    local = alias.asname or alias.name
                    tdefs = py_defs.get(tgt, {})
                    if alias.name in tdefs:
                        symbols[local] = tdefs[alias.name]
                    elif alias.name in py_globals.get(tgt, set()):
                        symbols[local] = (tgt, "global:" + alias.name)
                        g.add_shared(fid, alias.name)
                        g.add_shared(tgt, alias.name)
                        g.add_edge(fid, tgt, "shares_data_with")
                    else:
                        symbols[local] = (tgt, "module")

        def resolve_ref(expr, cls_name=None):
            """Resolve a Name/Attribute expr to (node_id, kind) or None."""
            if isinstance(expr, ast.Name):
                return symbols.get(expr.id)
            if isinstance(expr, ast.Attribute):
                base = expr.value
                if isinstance(base, ast.Name):
                    if base.id == "self" and cls_name:
                        mid = py_methods[fid].get(cls_name, {}).get(expr.attr)
                        return (mid, "function") if mid else None
                    sym = symbols.get(base.id)
                    if sym and sym[1] == "module":
                        tfid = sym[0]
                        hit = py_defs.get(tfid, {}).get(expr.attr)
                        if hit:
                            return hit
                        if expr.attr in py_globals.get(tfid, set()):
                            return (tfid, "global:" + expr.attr)
                        return (tfid, "module")
            return None

        def walk_callable(body_node, caller_id, cls_name=None):
            gnames = py_globals[fid]
            for sub in ast.walk(body_node):
                if isinstance(sub, ast.Call):
                    ref = resolve_ref(sub.func, cls_name)
                    if not ref or ref[0] is None:
                        continue
                    tid, kind = ref
                    if kind == "class":
                        g.add_edge(caller_id, tid, "instantiates")
                    elif kind == "function":
                        g.add_edge(caller_id, tid, "calls")
                    elif kind == "module":
                        g.add_edge(caller_id, tid, "calls", "low")
                elif isinstance(sub, ast.Name) and isinstance(sub.ctx, ast.Load):
                    if sub.id in gnames:
                        g.add_shared(caller_id, sub.id)
                    else:
                        sym = symbols.get(sub.id)
                        if sym and sym[1].startswith("global:"):
                            g.add_shared(caller_id, sym[1].split(":", 1)[1])
                            g.add_edge(caller_id, sym[0], "shares_data_with")

        for st in tree.body:
            if isinstance(st, (ast.FunctionDef, ast.AsyncFunctionDef)):
                walk_callable(st, f"{fid}::{st.name}")
            elif isinstance(st, ast.ClassDef):
                cid = f"{fid}::{st.name}"
                for base in st.bases:
                    ref = resolve_ref(base)
                    if ref and ref[1] == "class":
                        g.add_edge(cid, ref[0], "inherits")
                for sub in st.body:
                    if isinstance(sub, (ast.FunctionDef, ast.AsyncFunctionDef)):
                        walk_callable(sub, f"{fid}::{st.name}.{sub.name}", st.name)

    # ---- Pass 3: JS/TS regex scan ------------------------------------------
    js_call_note = bool(js_files)
    for fid, p in js_files.items():
        text = p.read_text(encoding="utf-8", errors="replace")
        for m in JS_DEF_RE.finditer(text):
            exported, kind, name = bool(m.group(1)), m.group(2), m.group(3)
            nid = f"{fid}::{name}"
            g.add_node(nid, "class" if kind == "class" else "function",
                       parent=fid, language=LANG_BY_EXT[p.suffix.lower()],
                       exported=exported, confidence="heuristic")
        for m in JS_ARROW_RE.finditer(text):
            nid = f"{fid}::{m.group(2)}"
            g.add_node(nid, "function", parent=fid,
                       language=LANG_BY_EXT[p.suffix.lower()],
                       exported=bool(m.group(1)), confidence="heuristic")
        for m in JS_EXPORT_CONST_RE.finditer(text):
            g.add_shared(fid, m.group(1))
        for m in JS_IMPORT_RE.finditer(text):
            spec = m.group(1)
            if not spec.startswith("."):
                g.external[spec.split("/")[0]] += 1
                continue
            base = (p.parent / spec).resolve()
            hit = None
            cands = [base] + [base.with_suffix(e) for e in JS_EXT] + \
                    [base / f"index{e}" for e in JS_EXT]
            for c in cands:
                try:
                    cid = rel_id(c, root.resolve())
                except ValueError:
                    continue
                if cid in g.nodes:
                    hit = cid
                    break
            if hit:
                g.add_edge(fid, hit, "imports")
            else:
                g.unresolved_imports += 1

    # ---- Stats --------------------------------------------------------------
    degree = Counter()
    for (s, t, _r) in g.edges:
        degree[s] += 1
        degree[t] += 1
    node_types = Counter(n["type"] for n in g.nodes.values())
    edge_types = Counter(r for (_s, _t, r) in g.edges)
    langs = Counter(n.get("language", "?") for n in g.nodes.values() if n["type"] == "file")
    stats = {
        "files_by_language": dict(langs.most_common()),
        "nodes_by_type": dict(node_types),
        "edges_by_relationship": dict(edge_types),
        "top_degree_nodes": [{"id": nid, "degree": d} for nid, d in degree.most_common(15)],
        "external_packages": dict(g.external.most_common(15)),
        "unresolved_imports": g.unresolved_imports,
        "coverage_notes": ([f"{len(js_files)} JS/TS file(s): imports/defs only — add call edges during enrichment."]
                           if js_call_note else [])
                          + [f"{sum(1 for n in g.nodes.values() if n['purpose'] == '(unscanned)')} node(s) still need a purpose."],
    }
    return g, stats


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("root", type=Path)
    ap.add_argument("-o", "--output", type=Path, default=Path("graph.json"))
    ap.add_argument("--include", action="append", default=[],
                    help="Only scan paths starting with this prefix (repeatable).")
    ap.add_argument("--skip-dirs", action="append", default=[],
                    help="Extra directory names to skip (repeatable).")
    ap.add_argument("--stats", action="store_true", help="Print stats to stderr.")
    args = ap.parse_args()

    root = args.root.resolve()
    if not root.is_dir():
        sys.exit(f"error: {root} is not a directory")
    g, stats = scan(root, args.include, args.skip_dirs)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(g.to_json(root, stats), indent=2))
    print(f"wrote {args.output} ({len(g.nodes)} nodes, {len(g.edges)} edges)")
    if args.stats:
        print(json.dumps(stats, indent=2), file=sys.stderr)


if __name__ == "__main__":
    main()

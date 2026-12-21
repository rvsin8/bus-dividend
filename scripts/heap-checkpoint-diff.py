"""Compare shallow heap categories in the isolated release workload without publishing raw heap strings."""
import argparse
import gzip
import importlib.util
import json
import re
from collections import Counter
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("heap_code", SCRIPT_DIR / "attribute-heap-code.py")
code = importlib.util.module_from_spec(spec)
spec.loader.exec_module(code)
APP_GROUPS = ("object", "array", "string", "concatenated string", "sliced string", "closure")


def snapshot_at(directory, cycle):
    label = {0: "start", 20: "end", 40: "late"}.get(cycle, f"cycle-{cycle}")
    return directory / f"{label}.heapsnapshot.gz"


def checkpoint(directory, cycle):
    path = snapshot_at(directory, cycle)
    with gzip.open(path) as stream:
        profile = json.load(stream)
    nodes, strings, meta = profile["nodes"], profile["strings"], profile["snapshot"]["meta"]
    fields = meta["node_fields"]
    kind, name, size = (fields.index(key) for key in ("type", "name", "self_size"))
    types = meta["node_types"][kind]
    totals, native, native_counts = Counter(), Counter(), Counter()
    for offset in range(0, len(nodes), len(fields)):
        cls, size_bytes = types[nodes[offset + kind]], nodes[offset + size]
        totals[cls] += size_bytes
        if cls == "native":
            raw = strings[nodes[offset + name]]
            if re.fullmatch(r"Performance\w+Timing|TaskAttributionTiming|LayoutShift(?:Attribution)?|DOMRectReadOnly", raw):
                group = raw
            elif raw.startswith("<"):
                group = "DOM elements"
            else:
                group = "Other native"
            native[group] += size_bytes
            native_counts[group] += 1
    # Restrict exported owner names to static filenames. Unresolved/browser/driver
    # instructions are grouped together. A named allocation is still V8 code.
    del profile, nodes, strings
    instructions = Counter()
    for owner in code.largest_owners(path, limit=None):
        instructions[owner["scriptFile"] or "no resolved script file"] += owner["shallowBytes"]
    return {"v8ShallowBytes": totals, "nativeBytes": native, "nativeCounts": native_counts,
            "instructionBytesByResolvedScript": instructions}


def differences(left, right):
    names = sorted(left.keys() | right.keys())
    return {n: right.get(n, 0) - left.get(n, 0) for n in names}


def compare(directory, start, middle, end):
    if not start < middle < end:
        raise ValueError("Give three chronological checkpoint numbers")
    memory = json.loads((directory / "memory.json").read_text())
    samples = {row["cycle"]: row for row in memory["soak"]}
    points = [start, middle, end]
    groups = {cycle: checkpoint(directory, cycle) for cycle in points}
    intervals = []
    for a, b in [(start, middle), (middle, end), (start, end)]:
        intervals.append({"from": a, "to": b, "usedHeapDelta": samples[b]["used"] - samples[a]["used"],
                          **{key: differences(groups[a][key], groups[b][key]) for key in groups[a]}})
    return {"checkpoints": points, "usedHeap": [samples[p]["used"] for p in points],
            "appGroups": list(APP_GROUPS), "intervals": intervals,
            "scope": "Each usedHeap sample is after forced GC and settling, before its snapshot. Snapshot shallow sizes do not partition the earlier usedHeap delta. V8 object/array/string/closure types are proxies and do not prove ownership of every node. Counting all instruction streams includes optimized code that the function-name walker cannot resolve."}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("checkpoints", type=int, nargs=3)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    result = compare(args.directory, *args.checkpoints)
    args.output.write_text(json.dumps(result, indent=2) + "\n")

"""Count known Bus Dividend object shapes, without exporting values or private heap strings."""
import argparse
import gzip
import json
from pathlib import Path

# Use several domain-specific keys for each shape. Wrapping arrays, strings and
# nested values are accounted for in the separate whole-heap category report.
SHAPES = {
    "study": {"createdAt", "checksum", "note", "snapshot", "title"},
    "worker transport": {"createdAt", "checksum", "note", "snapshotFile", "title"},
    "source snapshot": {"speed_rows", "events", "segments", "route_crosswalk"},
    "monthly observation": {"month", "route_id", "trip_type", "total_mileage", "total_operating_time"},
    "camera event": {"route", "program", "implementation_date"},
    "segment observation": {"route_id", "timepoint_stop_name", "next_timepoint_stop_name", "road_distance"},
    "route comparison": {"preMonths", "postMonths", "priorAble", "series", "valid"},
    "React fiber": {"return", "child", "memoizedState", "pendingProps", "alternate"},
}
KNOWN_KEYS = set.union(*SHAPES.values())
# The worker transport shares immutable source bytes through a Blob. Count its
# JS and native handles separately from domain objects and from OS process RSS.
FILE_HANDLES = {"object/Blob", "native/Blob", "object/ArrayBuffer", "native/system / JSArrayBufferData"}


def inspect(directory, cycle):
    name = {0: "start", 20: "end", 40: "late"}.get(cycle, f"cycle-{cycle}")
    with gzip.open(directory / f"{name}.heapsnapshot.gz") as stream:
        snapshot = json.load(stream)
    meta = snapshot["snapshot"]["meta"]
    fields, edge_fields = meta["node_fields"], meta["edge_fields"]
    kind, count, size, name = (fields.index(k) for k in ("type", "edge_count", "self_size", "name"))
    edge_type, name_index = (edge_fields.index(k) for k in ("type", "name_or_index"))
    types = meta["node_types"][kind]
    object_code = types.index("object")
    property_code = meta["edge_types"][edge_type].index("property")
    edges, nodes, strings = snapshot["edges"], snapshot["nodes"], snapshot["strings"]
    result = {shape: {"count": 0, "shallowBytes": 0} for shape in SHAPES}
    handles = {key: {"count": 0, "shallowBytes": 0} for key in sorted(FILE_HANDLES)}
    at = 0
    for idx in range(0, len(nodes), len(fields)):
        end = at + nodes[idx + count] * len(edge_fields)
        cls = types[nodes[idx + kind]]
        if cls in {"object", "native"}:
            handle = cls + "/" + strings[nodes[idx + name]]
            if handle in handles:
                handles[handle]["count"] += 1
                handles[handle]["shallowBytes"] += nodes[idx + size]
        if nodes[idx + kind] == object_code:
            properties = set()
            for edge in range(at, end, len(edge_fields)):
                if edges[edge + edge_type] == property_code:
                    key = strings[edges[edge + name_index]]
                    if key in KNOWN_KEYS:
                        properties.add(key)
            for shape, required in SHAPES.items():
                if required <= properties:
                    result[shape]["count"] += 1
                    result[shape]["shallowBytes"] += nodes[idx + size]
        at = end
    return {"cycle": cycle, "matchedShapes": result, "fileHandles": handles}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("cycles", nargs="+", type=int)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    report = {
        "scope": "Direct JS object nodes with all listed own-property edges. V8 may omit inline numeric fields; the matcher uses reference-bearing fields. Shallow bytes exclude property values and external file payloads. Matched classes provide additional evidence; unmatched objects and aggregate types remain part of the release gate.",
        "keys": {shape: sorted(keys) for shape, keys in SHAPES.items()},
        "checkpoints": [inspect(args.directory, cycle) for cycle in args.cycles],
    }
    args.output.write_text(json.dumps(report, indent=2) + "\n")

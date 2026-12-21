"""Summarize optimized V8 code owners from isolated lab snapshots without exporting heap strings."""
import gzip
import json
import sys
from pathlib import Path
from urllib.parse import urlsplit


def largest_owners(path, limit=12):
    with gzip.open(path) as stream:
        heap = json.load(stream)
    meta = heap["snapshot"]["meta"]
    nodes, edges, strings = heap["nodes"], heap["edges"], heap["strings"]
    fields, edge_fields = meta["node_fields"], meta["edge_fields"]
    width, edge_width = len(fields), len(edge_fields)
    kind, name, size, count = (fields.index(key) for key in ("type", "name", "self_size", "edge_count"))
    edge_kind, label, target = (edge_fields.index(key) for key in ("type", "name_or_index", "to_node"))
    code = meta["node_types"][kind].index("code")
    edge_kinds = meta["edge_types"][edge_kind]
    offsets, pos = [], 0
    streams = []
    for node in range(0, len(nodes), width):
        offsets.append(pos)
        pos += edge_width * nodes[node + count]
        if nodes[node + kind] == code and strings[nodes[node + name]] == "":
            streams.append(node)

    def children(node):
        if node is None:
            return
        start = offsets[node // width]
        for edge in range(start, start + nodes[node + count] * edge_width, edge_width):
            kind_name = edge_kinds[edges[edge + edge_kind]]
            field = None if kind_name in ("hidden", "element") else strings[edges[edge + label]]
            yield field, edges[edge + target]

    def field(node, label):
        return next((child for key, child in children(node) if key == label), None)

    owners = []
    for node in sorted(streams, key=lambda x: -nodes[x + size])[:limit]:
        data = field(field(node, "code"), "deoptimization_data")
        wrapper = next((child for _, child in children(data)
                        if strings[nodes[child + name]] == "system / SharedFunctionInfoWrapper"), None)
        function = next((child for _, child in children(wrapper)
                         if nodes[child + kind] == code), None)
        script = field(function, "script")
        uri = strings[nodes[script + name]] if script is not None else ""
        filename = Path(urlsplit(uri).path).name if uri.startswith(("https://", "http://")) else None
        owners.append({"shallowBytes": nodes[node + size],
                       "function": strings[nodes[function + name]] if function is not None else None,
                       "scriptFile": filename})
    return owners


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    stages = [(0, "start"), (20, "end"), (40, "late")]
    for path in sorted(folder.glob("cycle-*.heapsnapshot.gz")):
        number = path.name.removeprefix("cycle-").split(".", 1)[0]
        if number.isdigit():
            stages.append((int(number), "cycle-" + number))
    print(json.dumps({str(cycle): largest_owners(folder / (stage + ".heapsnapshot.gz"))
                      for cycle, stage in sorted(stages)}, indent=2))

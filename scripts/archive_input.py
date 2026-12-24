"""Read a bounded Bus Dividend report without extracting or executing its files."""
from hashlib import sha256
import json
import math
from pathlib import Path
from zipfile import ZipFile

MAX_MEMBER = 64 * 1024 * 1024
MEMBERS = {"report.html", "route-comparisons.csv", "study.json", "snapshot.json"}


def unique_object(pairs):
    obj = {}
    for key, value in pairs:
        if key in obj:
            raise ValueError(f"Duplicate JSON key: {key}")
        obj[key] = value
    return obj


def invalid_constant(value):
    raise ValueError(f"Nonfinite JSON number: {value}")


def finite_float(value):
    result = float(value)
    if not math.isfinite(result):
        raise ValueError("Nonfinite JSON number")
    return result


def decode_json(raw):
    return json.loads(raw.decode("utf-8"), object_pairs_hook=unique_object,
                      parse_constant=invalid_constant, parse_float=finite_float)


def same_json(a, b):
    """Compare parsed values without allowing Boolean/number substitutions."""
    if type(a) is not type(b):
        # JSON has one numeric type; tolerate 1 and 1.0 only for numbers.
        return type(a) in (int, float) and type(b) in (int, float) and a == b
    if isinstance(a, dict):
        return a.keys() == b.keys() and all(same_json(a[k], b[k]) for k in a)
    if isinstance(a, list):
        return len(a) == len(b) and all(same_json(x, y) for x, y in zip(a, b))
    return a == b


def read_report(path: Path):
    if path.stat().st_size > 2 * MAX_MEMBER:
        raise ValueError("Archive exceeds size limit")
    with ZipFile(path) as archive:
        info = archive.infolist()
        if len(info) != len(MEMBERS) or {item.filename for item in info} != MEMBERS:
            raise ValueError("Expected exactly the four original report members")
        for item in info:
            if item.file_size > MAX_MEMBER or item.flag_bits & 1:
                raise ValueError("Oversized or encrypted report member")
        raw = {name: archive.read(name) for name in MEMBERS}
    snapshot = decode_json(raw["snapshot.json"])
    study = decode_json(raw["study.json"])
    if not isinstance(snapshot, dict) or not isinstance(study, dict):
        raise ValueError("Snapshot and study must be JSON objects")
    digest = sha256(raw["snapshot.json"]).hexdigest()
    if study.get("checksum") != digest:
        raise ValueError("Study fingerprint does not match snapshot.json bytes")
    if not same_json(study.get("snapshot"), snapshot):
        raise ValueError("Embedded study snapshot differs from snapshot.json")
    return study, snapshot, raw["route-comparisons.csv"].decode("utf-8"), digest

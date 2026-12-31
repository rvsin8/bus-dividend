"""Compare every field in the published comparison ledger against pinned official rows."""

import argparse
from collections import Counter
from datetime import date, timedelta
from functools import lru_cache
import gzip
import hashlib
import itertools
import json
import math
from pathlib import Path

from fetch_data import verify_pins
from coverage_oracle import calendar_window, group_months, normalize, prior_year, read_source, window_values

OPTIONS = ["before_after", "year_matched", "M1", "M5", "B48", "B49"]
FIELDS = ["eligible", "reason", "beforeMph", "afterMph", "rawPercent", "netPercent", "beforeMiles",
          "beforeHours", "afterMiles", "afterHours", "firstBeforeMonth", "firstAfterMonth"]


KEYS = ["day", "period", "months", "warningDays", "methodOrControlRoute"]


def strict_json(raw):
    def unique(entries):
        result = {}
        for key, value in entries:
            if key in result:
                raise ValueError(f"Ambiguous JSON key: {key}")
            result[key] = value
        return result

    def finite(token):
        value = float(token)
        if not math.isfinite(value):
            raise ValueError(f"Non-finite number: {token}")
        return value

    return json.loads(raw, object_pairs_hook=unique, parse_constant=finite, parse_float=finite)


def check_bundle(data):
    raw = (data / "snapshot.json").read_bytes()
    digest = hashlib.sha256(raw).hexdigest()
    if digest != (data / "snapshot.sha256").read_text().strip():
        raise ValueError("Wrong snapshot fingerprint")
    if gzip.decompress((data / "snapshot.json.gz").read_bytes()) != raw:
        raise ValueError("The compressed snapshot served to readers differs from the source")
    snapshot = strict_json(raw)
    manifest = strict_json((data / "source-manifest.json").read_bytes())
    if snapshot["schema"] != "bus-dividend.snapshot/1.0":
        raise ValueError("Unknown snapshot schema")
    # Reuse the source importer for byte counts, provider metadata, aliases,
    # geography and exact observation lists. The calculations below stay separate.
    if verify_pins(data) != digest:
        raise ValueError("Mismatched source manifest")
    files = {p.relative_to(data).as_posix() for p in (data / "raw").glob("*.json.gz")}
    if files != {entry["file"] for entry in manifest["pulls"]}:
        raise ValueError("Raw file set differs from the manifest")
    counts = Counter(row["route_id"] for row in snapshot["speed_rows"])
    for entry in manifest["routes"]:
        route = entry["route"]
        matched = snapshot["route_crosswalk"].get(route)
        if matched != entry["matchedRouteId"] or counts[matched] != entry["sourceRowCount"]:
            raise ValueError(f"Wrong crosswalk or observation count for {route}")
    return digest, snapshot["study_routes"], len(files)


def verify(data):
    payload = (data / "published-comparisons.json.gz").read_bytes()
    ledger = strict_json(gzip.decompress(payload))
    if ledger["schema"] != "nyc.bus-comparisons/1" or ledger["keyFields"] != KEYS:
        raise ValueError("Published ledger schema or key order changed")
    snapshot_sha, routes, pulls = check_bundle(data)
    if ledger["routes"] != routes:
        raise ValueError("Row order differs from the reader's route list")
    if ledger["sourceSHA256"] != snapshot_sha:
        raise ValueError("The precomputed ledger belongs to a different snapshot")
    speeds, speed_sha = read_source(data, "monthly-speeds")
    events, register_sha = read_source(data, "camera-register")
    launches = {normalize(e["route"]): date.fromisoformat(e["implementation_date"][:10])
                for e in events if e["program"] == "ACE"}
    if len(launches) != sum(e["program"] == "ACE" for e in events):
        raise ValueError("Duplicate launch after route normalization")
    if set(ledger["routes"]) != set(launches) or len(ledger["routes"]) != len(launches):
        raise ValueError("Ledger route IDs do not match the official ACE register")
    if ledger["columns"] != FIELDS:
        raise ValueError("Published ledger columns changed")

    @lru_cache(maxsize=None)
    def observations(day, period):
        return group_months(speeds, day, period)

    @lru_cache(maxsize=None)
    def measured(route, day, period, window):
        return window_values(observations(day, period), route, window)

    def count_months(route, day, period, months):
        by_month = observations(day, period)
        return sum((route, month) in by_month for month in months)

    reasons = Counter()
    settings = set()
    rows_checked = 0
    for day, period, length, warning, option in itertools.product(
            ("1", "2"), ("All", "Peak", "Off-Peak"), (3, 6, 12), (0, 60), OPTIONS):
        key = "/".join(map(str, (day, period, length, warning, option)))
        settings.add(key)
        ledger_rows = ledger["comparisons"][key]
        if len(ledger_rows) != len(launches):
            raise ValueError(f"Missing rows at {key}")
        for route, actual in zip(ledger["routes"], ledger_rows):
            launch = launches[route]
            post_months = tuple(calendar_window(launch + timedelta(days=warning), 1, length))
            pre_months = tuple(prior_year(post_months) if option == "year_matched"
                               else calendar_window(launch, -length, length))
            pre = measured(route, day, period, pre_months)
            post = measured(route, day, period, post_months)
            raw = net = None
            valid = False
            if pre_months[-1] >= launch.isoformat()[:7]:
                reason = "Year-matched baseline overlaps launch"
                pre = {**pre, "speed": None, "hours": None, "miles": None}
            elif pre["speed"] is None or pre["speed"] <= 0 or post["speed"] is None:
                available_before = count_months(route, day, period, pre_months)
                available_after = count_months(route, day, period, post_months)
                reason = f"Incomplete panel · {available_before}/{length} before, {available_after}/{length} after"
            else:
                raw = 100 * (post["speed"] - pre["speed"]) / pre["speed"]
                valid, reason = True, "Complete monthly panel"
                if option not in ("before_after", "year_matched"):
                    cb = measured(option, day, period, pre_months)["speed"]
                    ca = measured(option, day, period, post_months)["speed"]
                    if route == option or any(normalize(e["route"]) == option and
                                              e["implementation_date"][:7] <= post_months[-1] for e in events):
                        valid, reason = False, "Comparison route has enforcement exposure"
                    elif cb is None or ca is None:
                        valid, reason = False, "Comparison-route panel is incomplete"
                    else:
                        net = ((post["speed"] - pre["speed"]) - (ca - cb)) / pre["speed"] * 100
            wanted = [valid, reason, pre["speed"], post["speed"], raw, net, pre["miles"], pre["hours"],
                      post["miles"], post["hours"], pre_months[0], post_months[0]]
            if len(actual) != len(wanted):
                raise ValueError(f"Wrong number of published fields for {key} {route}")
            for field, observed, expected in zip(FIELDS, actual, wanted):
                if observed != expected or isinstance(observed, bool) != isinstance(expected, bool):
                    raise ValueError(f"{route} {key} {field}: source rows give {expected!r}, ledger says {observed!r}")
            rows_checked += 1
            reasons[reason.split(" · ")[0]] += 1
    if set(ledger["comparisons"]) != settings:
        raise ValueError("Ledger contains untested or missing settings")
    return {"passed": True, "pinnedDownloads": pulls, "routes": len(launches), "settings": len(settings), "rows": rows_checked,
            "fieldsPerRow": len(FIELDS), "statuses": dict(reasons), "snapshotSha256": snapshot_sha,
            "compressedLedgerSha256": hashlib.sha256(payload).hexdigest(),
            "officialMonthlyBytesSha256": speed_sha, "officialRegisterBytesSha256": register_sha}


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--data", type=Path, required=True)
    p.add_argument("--output", type=Path, help="Optional JSON receipt. Defaults to stdout.")
    args = p.parse_args()
    result = verify(args.data)
    if args.output is None:
        print(json.dumps(result, indent=2))
        raise SystemExit(0)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2) + "\n")
    print(f'{result["rows"]} route/setting rows × {result["fieldsPerRow"]} fields match independently.')

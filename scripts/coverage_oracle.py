"""Calculate the published comparison from the pinned official rows, independently of the app."""

import argparse
import csv
from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal
import gzip
import hashlib
import json
import math
from pathlib import Path


def month_of(day, offset=0):
    year, month = divmod(day.year * 12 + day.month - 1 + offset, 12)
    return f"{year:04d}-{month + 1:02d}"


def calendar_window(day, start, count=3):
    return [month_of(day, offset) for offset in range(start, start + count)]


def prior_year(months):
    return [f"{int(month[:4]) - 1:04d}{month[4:]}" for month in months]


def read_source(directory, name):
    payload = gzip.decompress((directory / "raw" / (name + ".json.gz")).read_bytes())
    return json.loads(payload), hashlib.sha256(payload).hexdigest()


def binary_sum(values):
    # Explicit ordinary addition keeps binary64 semantics across Python versions
    # (Python 3.12 changed the built-in floating-point summation algorithm).
    result = 0.0
    for value in values:
        result += value
    return result


def normalize(route):
    return route.upper().replace("-", "").replace(" ", "").replace("SBS", "+")


def group_months(rows, day="1", period="All"):
    by_month = defaultdict(list)
    keys = set()
    for row in rows:
        if row["day_type"] != day or (period != "All" and row["period"] != period):
            continue
        route = normalize(row["route_id"])
        key = (route, row["month"], row["day_type"], row["trip_type"], row["period"])
        if key in keys:
            raise ValueError(f"Duplicate source key: {key}")
        keys.add(key)
        miles, hours = Decimal(row["total_mileage"]), Decimal(row["total_operating_time"])
        if not miles.is_finite() or not hours.is_finite() or miles < 0 or hours <= 0:
            raise ValueError(f"Invalid source measurement: {key}")
        if abs(miles / hours - Decimal(row["average_speed"])) > Decimal("0.00001"):
            raise ValueError(f"Reported speed does not match miles and hours: {key}")
        by_month[route, row["month"][:7]].append((miles, hours))
    return by_month


def window_values(measures, route, months):
    monthly = [measures.get((route, month), []) for month in months]
    count = sum(map(len, monthly))
    complete = all(monthly)
    result = {"months": months, "speed": None, "rows": count, "miles": None, "hours": None}
    if not complete:
        return result
    miles = binary_sum(binary_sum(float(m) for m, _ in month) for month in monthly)
    hours = binary_sum(binary_sum(float(h) for _, h in month) for month in monthly)
    speed = miles / hours

    # Also check an independent decimal quotient over all original values,
    # without monthly grouping. Exact browser parity is checked separately.
    exact_speed = sum(m for month in monthly for m, _ in month) / sum(h for month in monthly for _, h in month)
    if not math.isclose(speed, float(exact_speed), rel_tol=1e-13):
        raise ValueError(f"Independent decimal quotient differs for {route} {months}")
    return {**result, "speed": speed, "miles": miles, "hours": hours}


def comparison(measures, route, before, after):
    pre = window_values(measures, route, before)
    post = window_values(measures, route, after)
    change = None
    if pre["speed"] is not None and pre["speed"] > 0 and post["speed"] is not None:
        change = 100 * (post["speed"] - pre["speed"]) / pre["speed"]
    return {"before": pre, "after": post, "rawChangePct": change}


def build_oracle(data_dir):
    speeds, speed_sha = read_source(data_dir, "monthly-speeds")
    events, register_sha = read_source(data_dir, "camera-register")
    bundled_bytes = (data_dir / "snapshot.json").read_bytes()
    bundled = json.loads(bundled_bytes)
    fingerprint = hashlib.sha256(bundled_bytes).hexdigest()
    if (data_dir / "snapshot.sha256").read_text().strip() != fingerprint:
        raise ValueError("The bundled snapshot checksum does not match its bytes.")
    if speeds != bundled["speed_rows"] or events != bundled["events"]:
        raise ValueError("Bundled comparison observations or camera dates differ from the pinned raw arrays.")

    manifest = json.loads((data_dir / "source-manifest.json").read_bytes())
    catalog, catalog_sha = read_source(data_dir, "route-counts")
    for label, checksum in [("monthly-speeds", speed_sha), ("camera-register", register_sha), ("route-counts", catalog_sha)]:
        record, = [item for item in manifest["pulls"] if item["label"] == label]
        if record["sha256"] != checksum:
            raise ValueError(f"Raw payload does not match the source manifest: {label}")
    if manifest["snapshotSHA256"] != fingerprint:
        raise ValueError("Source manifest does not identify this snapshot.")
    route_catalog = {normalize(row["route_id"]) for row in catalog}
    through = max(row["month"][:7] for row in speeds)
    measured_routes = {normalize(row["route_id"]) for row in speeds}
    measures = group_months(speeds)
    rows = {}
    for event in events:
        if event["program"] != "ACE":
            continue
        route = normalize(event["route"])
        if route in rows:
            raise ValueError(f"Multiple ACE launch records for {route}")
        launch = date.fromisoformat(event["implementation_date"][:10])
        after = calendar_window(launch + timedelta(days=60), 1)
        before = calendar_window(launch, -3)
        matched = prior_year(after)
        base = comparison(measures, route, before, after)
        matched_result = comparison(measures, route, matched, after)
        if base["rawChangePct"] is not None:
            status = "available"
        elif route not in route_catalog:
            status = "unmatched"
        elif after[-1] > through:
            status = "later-months"
        elif route in measured_routes:
            status = "incomplete"
        else:
            status = "missing-observations"
        earlier = sorted(e["implementation_date"][:10] for e in events if e["program"] == "ABLE"
                         and normalize(e["route"]) == route and e["implementation_date"][:10] < launch.isoformat())
        rows[route] = {"launch": launch.isoformat(), "requiredThrough": after[-1], "coverage": status,
                       "earlierBusLaneDate": earlier[0] if earlier else None,
                       "before_after": base, "year_matched": matched_result,
                       "previousCalendarContext": {
                           "before_after": comparison(measures, route, prior_year(before), prior_year(after)),
                           "year_matched": comparison(measures, route, prior_year(matched), prior_year(after)),
                       }}
    return {"snapshotSha256": fingerprint,
            "sourceHashes": {"cudb-vcni": speed_sha, "ki2b-sg5y": register_sha},
            "weekdayRows": sum(len(values) for values in measures.values()),
            "comparable": sorted(route for route, item in rows.items() if item["before_after"]["rawChangePct"] is not None),
            "routes": rows}


def write_comparison_table(findings, destination):
    names = ["route", "coverage", "camera_register_date", "earlier_bus_lane_date", "method",
             "before_months", "after_months", "before_source_rows", "after_source_rows",
             "before_miles", "before_hours", "after_miles", "after_hours", "before_mph", "after_mph",
             "percent_change", "same_windows_last_year_percent_change", "required_through", "snapshot_sha256"]
    with destination.open("w", newline="") as target:
        writer = csv.writer(target)
        writer.writerow(names)
        for route, row in sorted(findings["routes"].items()):
            for method in ("before_after", "year_matched"):
                before, after = row[method]["before"], row[method]["after"]
                writer.writerow([route, row["coverage"], row["launch"], row["earlierBusLaneDate"], method,
                                 ";".join(before["months"]), ";".join(after["months"]), before["rows"], after["rows"],
                                 before["miles"], before["hours"], after["miles"], after["hours"], before["speed"],
                                 after["speed"], row[method]["rawChangePct"],
                                 row["previousCalendarContext"][method]["rawChangePct"],
                                 row["requiredThrough"], findings["snapshotSha256"]])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--csv", type=Path, help="Optional table for independent review")
    args = parser.parse_args()
    findings = build_oracle(args.data)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(findings, indent=2, allow_nan=False) + "\n")
    if args.csv:
        args.csv.parent.mkdir(parents=True, exist_ok=True)
        write_comparison_table(findings, args.csv)
    print(f'{len(findings["comparable"])} comparable of {len(findings["routes"])} ACE routes, {findings["weekdayRows"]} weekday rows.')

"""Project route-level monthly rows from the project's pinned JSON into a TSV."""
import csv
import json
import math
from pathlib import Path
import sys

def project(source, target):
    payload = json.loads(Path(source).read_bytes())
    if payload.get("schema") != "bus-dividend.snapshot/1.0":
        raise ValueError("unsupported source schema")
    route = payload["route_crosswalk"]["M15+"]
    with open(target, "w", encoding="utf-8", newline="") as destination:
        tsv = csv.writer(destination, delimiter="\t", lineterminator="\n")
        for row in payload["speed_rows"]:
            if row["route_id"] != route:
                continue
            month = row["month"][:7]
            day, period = row["day_type"], row["period"]
            miles, hours = float(row["total_mileage"]), float(row["total_operating_time"])
            if (day not in {"1", "2"} or period not in {"Peak", "Off-Peak"}
                or len(month) != 7 or not all(map(math.isfinite, (miles, hours)))
                or miles < 0 or hours <= 0):
                raise ValueError(f"invalid source row for {month}")
            tsv.writerow((month, day, "peak" if period == "Peak" else "off", miles, hours))

if __name__ == "__main__":
    project(*sys.argv[1:])

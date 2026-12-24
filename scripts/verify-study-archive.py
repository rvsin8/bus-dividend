"""Check CSV evidence against the source inside an exported Bus Dividend ZIP."""
import argparse
import csv
import io
import json
import math
from pathlib import Path
from zipfile import BadZipFile
from archive_input import read_report
from archive_replay import Replay, METHODS, decimal

COLUMNS = ["route","borough","ACE_launch","prior_ABLE","method","day_type","period",
           "window_months","warning_window_days","pre_months","post_months","pre_mph",
           "post_mph","raw_change_pct","comparison_net_change_pct","eligible","status",
           "annual_cost_usd_user_assumption","modeled_hours_per_1000_usd","snapshot_sha256"]

NUMERIC = {"window_months","warning_window_days","pre_mph","post_mph","raw_change_pct",
           "comparison_net_change_pct","annual_cost_usd_user_assumption","modeled_hours_per_1000_usd"}

def text_cell(v):
    if isinstance(v, bool):
        return str(v).lower()
    if v is None:
        return ""
    # Match the application's formula-protection contract for textual CSV fields.
    if isinstance(v, str) and (v.startswith(("\t","\r","\n")) or v.lstrip("\ufeff \t\r\n").startswith(("=","+","@","-"))):
        return "'"+v
    return str(v)


def expected_row(replay, route, digest):
    c = replay.config
    r = replay.compare(route)
    return dict(zip(COLUMNS, [route,r["borough"],r["launch"],r["prior"],METHODS[c["method"]],
                "Weekday" if c["day"]=="1" else "Weekend",c["period"],c["window"],c["warningDays"],
                ";".join(r["before"]),";".join(r["after"]),None if r["pre"] is None else r["pre"][0],
                None if r["post"] is None else r["post"][0],r["raw"],r["net"],r["eligible"],r["status"],
                replay.costs.get(route,{}).get("annualCost"),r["hours_per_1000"],digest],strict=True))


def verify(path):
    study,snapshot,csv_text,digest=read_report(path)
    replay=Replay(study,snapshot)
    routes=[r for r in replay.routes if study["borough"]=="All boroughs" or replay.boroughs.get(r,"Unknown")==study["borough"]]
    reader=csv.reader(io.StringIO(csv_text,newline=""),strict=True)
    if next(reader,None)!=COLUMNS:
        raise ValueError("Unexpected CSV columns")
    seen=set()
    for cells in reader:
        if len(cells)!=len(COLUMNS):
            raise ValueError("Wrong number of CSV cells")
        row=dict(zip(COLUMNS,cells,strict=True))
        route=row["route"]
        if route not in routes or route in seen:
            raise ValueError(f"Unexpected or duplicate route: {route}")
        seen.add(route)
        expected=expected_row(replay,route,digest)
        for key,wanted in expected.items():
            actual=row[key]
            if key in NUMERIC and wanted is not None:
                matched = bool(actual) and math.isclose(float(decimal(actual)),float(decimal(wanted)),rel_tol=1e-11,abs_tol=1e-9)
            else:
                matched = actual==text_cell(wanted)
            if not matched:
                raise ValueError(f"{route}: {key} is inconsistent with source/settings")
    if seen!=set(routes):
        raise ValueError("CSV is missing one or more selected routes")
    return {"status":"consistent","snapshot_sha256":digest,"routes_checked":len(seen),
            "fields_per_route":len(COLUMNS),"scope":"CSV arithmetic and archive consistency only; no source authenticity, HTML rendering, or causal validation"}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive",type=Path)
    args=parser.parse_args()
    try:
        result=verify(args.archive)
    except (ValueError,KeyError,TypeError,OverflowError,OSError,BadZipFile,csv.Error,ArithmeticError) as error:
        parser.exit(1,f"REJECTED: {error}\n")
    print(json.dumps(result,indent=2))


if __name__=="__main__":
    main()

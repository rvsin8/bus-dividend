"""Independent decimal replay of exported Bus Dividend monthly comparisons.

This module checks the arithmetic used by the existing export format. It does
not authenticate a source agency or establish causality.
"""
from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation
import re

COHORT = ("M15+", "M23+", "B44+", "B46+", "Q44+", "BX12+", "B41",
          "S79+", "M60+", "Q53+")
CONTROLS = ("M1", "M5", "B48", "B49")
METHODS = {"before_after": "Before / after",
           "year_matched": "Same months, year prior",
           "control": "Comparison-route sensitivity"}


def normalize(route):
    if not isinstance(route, str):
        raise ValueError("Invalid route identifier")
    return route.upper().replace("SBS", "+").replace(" ", "")


def decimal(value):
    if isinstance(value, bool) or not isinstance(value, (str, int, float, Decimal)):
        raise ValueError("Invalid numeric value")
    if len(str(value)) > 80:
        raise ValueError("Numeric value is too long")
    try:
        x = Decimal(str(value))
    except InvalidOperation as e:
        raise ValueError("Invalid numeric value") from e
    if not x.is_finite() or abs(x) > Decimal("1e20") or (x != 0 and x.adjusted() < -40):
        raise ValueError("Numeric value outside replay range")
    return x


def month_index(value):
    if not isinstance(value, str) or not re.match(r"^\d{4}-(0[1-9]|1[0-2])-", value):
        raise ValueError("Invalid calendar month")
    d = date.fromisoformat(value[:10])
    return d.year * 12 + d.month - 1


def month_str(i):
    year, month = divmod(i, 12)
    return f"{year:04d}-{month+1:02d}"


def selection(study):
    c = study["config"]
    if (type(c["window"]) is not int or c["window"] not in (3, 6, 12)
            or c["day"] not in ("1", "2") or c["period"] not in ("All", "Peak", "Off-Peak")
            or c["method"] not in METHODS or c["control"] not in CONTROLS
            or type(c["warningDays"]) is not int or c["warningDays"] not in (0, 60)):
        raise ValueError("Unsupported comparison settings")
    return c


class Replay:
    def __init__(self, study, snapshot):
        self.config = selection(study)
        self.study = study
        if snapshot.get("schema") != "bus-dividend.snapshot/1.0":
            raise ValueError("Unsupported snapshot schema")
        self.routes = snapshot.get("study_routes", list(COHORT))
        if not isinstance(self.routes, list) or not self.routes or len(set(self.routes)) != len(self.routes):
            raise ValueError("Invalid route register")
        self.events = defaultdict(dict)
        for row in snapshot["events"]:
            route = normalize(row["route"])
            prog = row["program"]
            if prog not in ("ACE", "ABLE") or prog in self.events[route]:
                raise ValueError("Unknown or duplicate intervention")
            month_index(row["implementation_date"])
            self.events[route][prog] = row["implementation_date"]
        if "study_routes" in snapshot and set(self.routes) != {r for r, x in self.events.items() if "ACE" in x}:
            raise ValueError("Study routes do not match ACE register")
        self.boroughs = {}
        self.months = defaultdict(list)
        keys = set()
        for row in snapshot["speed_rows"]:
            r = normalize(row["route_id"])
            if row["day_type"] not in ("1", "2") or row["period"] not in ("Peak", "Off-Peak"):
                raise ValueError("Invalid measurement dimensions")
            m = month_index(row["month"])
            k = (r, m, row["day_type"], row["period"], row["trip_type"])
            if k in keys:
                raise ValueError(f"Duplicate canonical source stratum: {k}")
            keys.add(k)
            self.boroughs.setdefault(r, row["borough"])
            miles, hours, speed = map(decimal, (row["total_mileage"], row["total_operating_time"], row["average_speed"]))
            if miles < 0 or hours <= 0 or speed <= 0 or abs(miles/hours-speed) > Decimal("0.00001"):
                raise ValueError(f"Invalid source ratio: {k}")
            if row["day_type"] == self.config["day"] and (self.config["period"] == "All" or row["period"] == self.config["period"]):
                self.months[r, m].append((miles, hours))
        if not keys:
            raise ValueError("Empty measurement table")
        if study["route"] not in self.routes or study["borough"] not in {"All boroughs", *self.boroughs.values()}:
            raise ValueError("Invalid study scope")
        self.costs = study["costs"]
        if not isinstance(self.costs, dict):
            raise ValueError("Invalid cost assumptions")
        for route, value in self.costs.items():
            if route not in self.routes or not isinstance(value, dict) or not (0 < decimal(value["annualCost"]) <= Decimal("1e10")):
                raise ValueError("Invalid cost assumption")

    def window(self, route, indices):
        available = [self.months.get((route, month)) for month in indices]
        count = sum(bool(x) for x in available)
        if count != len(indices):
            return None, count
        miles = sum(m for month in available for m, _ in month)
        hours = sum(h for month in available for _, h in month)
        return (miles / hours, miles, hours), count

    def compare(self, route):
        c = self.config
        event = self.events[route].get("ACE")
        prior = self.events[route].get("ABLE")
        base = dict(route=route, borough=self.boroughs.get(route, "Unknown"),
                    launch=event[:10] if event else "", prior=bool(prior and (not event or prior < event)),
                    before=[], after=[], pre=None, post=None, raw=None, net=None,
                    eligible=False, status="No ACE launch date", hours_per_1000=None)
        if event is None:
            return base
        launch = month_index(event)
        d = date.fromisoformat(event[:10]) + timedelta(days=c["warningDays"])
        start = d.year*12+d.month
        post_months = list(range(start, start+c["window"]))
        pre_months = ([m-12 for m in post_months] if c["method"] == "year_matched"
                      else list(range(launch-c["window"], launch)))
        pre, npre = self.window(route, pre_months)
        post, npost = self.window(route, post_months)
        base.update(before=list(map(month_str,pre_months)), after=list(map(month_str,post_months)), pre=pre, post=post)
        if pre_months[-1] >= launch:
            base.update(pre=None, status="Year-matched baseline overlaps launch")
            return base
        if pre is None or post is None or pre[0] <= 0:
            base["status"] = f"Incomplete panel · {npre}/{c['window']} before, {npost}/{c['window']} after"
            return base
        delta = post[0]-pre[0]
        base.update(raw=100*delta/pre[0], eligible=True, status="Complete monthly panel")
        if c["method"] == "control":
            control = c["control"]
            if control == route or any(month_index(e) <= post_months[-1] for e in self.events[control].values()):
                base.update(eligible=False, status="Comparison route has enforcement exposure")
            else:
                cp, _ = self.window(control, pre_months)
                ca, _ = self.window(control, post_months)
                if cp is None or ca is None:
                    base.update(eligible=False, status="Comparison-route panel is incomplete")
                else:
                    base["net"] = 100*(delta-(ca[0]-cp[0]))/pre[0]
        if base["eligible"] and post[0]>0 and route in self.costs:
            annual = post[1]*12/c["window"]
            base["hours_per_1000"] = annual*(1/pre[0]-1/post[0])/decimal(self.costs[route]["annualCost"])*1000
        return base

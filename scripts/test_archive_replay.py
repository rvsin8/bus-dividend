from copy import deepcopy
from decimal import Decimal
import unittest
from archive_replay import Replay


def example():
    def row(route, month, miles, hours, period="Peak"):
        return dict(route_id=route, month=month+"-01T00:00:00", borough="Queens",
                    day_type="1", trip_type="Local", period=period,
                    total_mileage=str(miles), total_operating_time=str(hours),
                    average_speed=str(Decimal(miles)/Decimal(hours)))
    rows = []
    for month in ("2024-01","2024-02","2024-03"):
        rows.extend((row("Q1",month,6,1), row("Q1",month,28,2,"Off-Peak"),
                     row("M1",month,10,1)))
    for month in ("2024-05","2024-06","2024-07"):
        rows.extend((row("Q1",month,12,1), row("Q1",month,28,2,"Off-Peak"),
                     row("M1",month,11,1)))
    snap = dict(schema="bus-dividend.snapshot/1.0", study_routes=["Q1"],
                events=[dict(route="Q1",program="ACE",implementation_date="2024-04-01")],
                speed_rows=rows)
    study = dict(config=dict(window=3,day="1",period="All",warningDays=0,
                            method="before_after",control="M1"), route="Q1",borough="Queens",
                 costs={"Q1":{"annualCost":1200,"note":"Illustrative"}})
    return study, snap


class ReplayTests(unittest.TestCase):
    def test_weighted(self):
        s,d=example()
        r=Replay(s,d).compare("Q1")
        self.assertTrue(r["eligible"])
        self.assertEqual(r["pre"][1:], (102,9))
        self.assertEqual(r["post"][1:], (120,9))
        self.assertAlmostEqual(float(r["raw"]), 100*18/102)
        self.assertAlmostEqual(float(r["hours_per_1000"]), (480*(9/102-9/120))/1.2)

    def test_control(self):
        s,d=example()
        s["config"]["method"]="control"
        r=Replay(s,d).compare("Q1")
        self.assertAlmostEqual(float(r["net"]), 100/(34/3))
        d["events"].append(dict(route="M1",program="ABLE",implementation_date="2024-07-01"))
        r=Replay(s,d).compare("Q1")
        self.assertFalse(r["eligible"])
        self.assertIsNone(r["net"])
        self.assertIsNone(r["hours_per_1000"])
        self.assertIsNotNone(r["raw"])

    def test_missing(self):
        s,d=example()
        d["speed_rows"]=[x for x in d["speed_rows"] if not (x["route_id"]=="Q1" and x["month"].startswith("2024-03"))]
        r=Replay(s,d).compare("Q1")
        self.assertFalse(r["eligible"])
        self.assertEqual(r["status"],"Incomplete panel · 2/3 before, 3/3 after")
        self.assertIsNone(r["pre"])
        self.assertIsNone(r["raw"])

    def test_duplicate_alias(self):
        s,d=example()
        extra=deepcopy(d["speed_rows"][0]); extra["route_id"]="q1 "
        d["speed_rows"].append(extra)
        with self.assertRaisesRegex(ValueError,"Duplicate canonical"):
            Replay(s,d)

    def test_overlap(self):
        s,d=example()
        s["config"].update(window=12, method="year_matched",warningDays=60)
        r=Replay(s,d).compare("Q1")
        self.assertEqual(r["status"],"Year-matched baseline overlaps launch")
        self.assertIsNone(r["pre"])


if __name__ == "__main__":
    unittest.main()

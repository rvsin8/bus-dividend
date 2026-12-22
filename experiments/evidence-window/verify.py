"""Check the built HTML against a direct reading of the pinned source JSON."""
import json
from decimal import Decimal
from itertools import product
from pathlib import Path
from re import findall
import subprocess
import sys
import tempfile

def mph(rows):
    miles = sum(Decimal(row["total_mileage"]) for row in rows)
    hours = sum(Decimal(row["total_operating_time"]) for row in rows)
    return miles / hours

def main(source):
    home = Path(__file__).resolve().parent
    data = json.loads(source.read_text())
    all_rows = data["speed_rows"]
    route = data["route_crosswalk"]["M15+"]
    after = ["2024-09", "2024-10", "2024-11"]
    with tempfile.TemporaryDirectory() as directory:
        temp = Path(directory)
        subprocess.run(["sh", home/"build.sh", source, temp/"site"], check=True)
        pages = list((temp/"site").glob("*.html"))
        assert len(pages) == 12
        for day, period, baseline in product(("1", "2"), ("all", "peak", "off"), ("near", "year")):
            before = ["2024-03", "2024-04", "2024-05"] if baseline=="near" else ["2023-09", "2023-10", "2023-11"]
            key = "index" if (day, period, baseline)==("1","all","near") else f"{day}-{period}-{baseline}"
            doc = (temp/"site"/f"{key}.html").read_text()
            panel = lambda months: [r for r in all_rows if r["route_id"]==route and r["day_type"]==day
                and r["month"][:7] in months and (period=="all" or r["period"]=={"off":"Off-Peak","peak":"Peak"}[period])]
            b,a = mph(panel(before)),mph(panel(after))
            assert f'{b:.2f} mph before · {a:.2f} mph after' in doc, key
            assert f'id="delta">{a-b:+.2f} mph' in doc, key
            assert "No direction-level estimate" in doc and "not a camera-effect estimate" in doc
            assert len(findall(r'<tr><th scope="row">',doc))==6
            assert len(findall(r' aria-current="page">',doc))==3
            for target in findall(r'href="([a-z0-9-]+\.html)"',doc):
                assert (temp/"site"/target).is_file(), target
        default = (temp/"site"/"index.html").read_text()
        assert "7.63 mph before · 7.43 mph after" in default
        data["speed_rows"] = [row for row in all_rows if not (row["route_id"]==route and row["month"][:7]=="2024-09")]
        missing = temp/"incomplete.json"
        missing.write_text(json.dumps(data))
        subprocess.run(["sh", home/"build.sh", missing, temp/"incomplete"], check=True)
        result = (temp/"incomplete"/"index.html").read_text()
        assert "Not enough data" in result and "No row" in result and "mph before" not in result
        for missing_period, missing_key, present_key in [
            ("Peak", "peak", "off"), ("Off-Peak", "off", "peak")
        ]:
            data["speed_rows"] = [row for row in all_rows if not (
                row["route_id"] == route and row["month"][:7] == "2024-09"
                and row["day_type"] == "1" and row["period"] == missing_period
            )]
            partial = temp/"partial.json"
            partial.write_text(json.dumps(data))
            outlet = temp/missing_key
            subprocess.run(["sh", home/"build.sh", partial, outlet], check=True)
            for suffix, all_name in [("near", "index"), ("year", "1-all-year")]:
                for stem in [all_name, f"1-{missing_key}-{suffix}"]:
                    doc = (outlet/f"{stem}.html").read_text()
                    assert 'id="delta">Not enough data' in doc, stem
                    assert f"Sep 2024 ({missing_period.lower()})" in doc, stem
                    assert "mph before" not in doc, stem
                for stem in [f"1-{present_key}-{suffix}", f"2-all-{suffix}"]:
                    assert (outlet/f"{stem}.html").read_bytes() == (
                        temp/"site"/f"{stem}.html"
                    ).read_bytes(), stem
    print("12 source-backed comparisons; navigation, missing-month, and partial-month checks passed.")
if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve())

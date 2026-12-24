"""Synthetic archive contract tests; no real transit outcomes asserted."""
import csv
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from zipfile import ZipFile
from test_archive_replay import example

SCRIPT=Path(__file__).with_name("verify-study-archive.py")
SPEC=importlib.util.spec_from_file_location("verify_study_archive",SCRIPT)
MOD=importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MOD)


class ArchiveTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path=Path(self.tmp.name)/"study.zip"
        self.study,self.snapshot=example()
        self.raw=json.dumps(self.snapshot,separators=(",",":")).encode()
        self.digest=hashlib.sha256(self.raw).hexdigest()
        self.study.update(snapshot=self.snapshot, checksum=self.digest)
        # Independently calculated expected CSV row from fixed synthetic values.
        self.row=["Q1","Queens","2024-04-01","false","Before / after","Weekday","All",3,0,
                  "2024-01;2024-02;2024-03","2024-05;2024-06;2024-07",
                  102/9,120/9,100*18/102,"","true","Complete monthly panel",1200,
                  480*(9/102-9/120)/1.2,self.digest]

    def make(self, rows):
        out=io.StringIO(newline="")
        writer=csv.writer(out,quoting=csv.QUOTE_ALL)
        writer.writerow(MOD.COLUMNS)
        writer.writerows(rows)
        with ZipFile(self.path,"w") as f:
            f.writestr("report.html","<p>Synthetic fixture only.</p>")
            f.writestr("snapshot.json",self.raw)
            f.writestr("study.json",json.dumps(self.study,indent=2))
            f.writestr("route-comparisons.csv",out.getvalue())

    def test_cli(self):
        self.make([self.row])
        run=subprocess.run([sys.executable,str(SCRIPT),str(self.path)],capture_output=True,text=True)
        self.assertEqual(run.returncode,0,run.stderr)
        self.assertEqual(json.loads(run.stdout)["routes_checked"],1)

    def test_mutated_value(self):
        self.row[13]=99
        self.make([self.row])
        with self.assertRaisesRegex(ValueError,"raw_change_pct"):
            MOD.verify(self.path)

    def test_missing_and_duplicate(self):
        for rows in ([],[self.row,self.row]):
            self.make(rows)
            with self.assertRaises(ValueError):
                MOD.verify(self.path)

    def test_mutated_status(self):
        self.row[15]="false"
        self.make([self.row])
        with self.assertRaisesRegex(ValueError,"eligible"):
            MOD.verify(self.path)

    def test_mutated_hash(self):
        self.row[-1]="0"*64
        self.make([self.row])
        with self.assertRaisesRegex(ValueError,"snapshot_sha256"):
            MOD.verify(self.path)

if __name__=="__main__":
    unittest.main()

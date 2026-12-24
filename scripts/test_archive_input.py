import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from zipfile import ZipFile
from archive_input import read_report, same_json


class InputTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name) / "receipt.zip"
        self.snapshot = b'{"rows":[{"miles":"12","hours":"2"}]}'
        self.study = {"snapshot": json.loads(self.snapshot),
                      "checksum": hashlib.sha256(self.snapshot).hexdigest()}

    def archive(self, *, snapshot=None, study=None, extra=None):
        with ZipFile(self.path, "w") as zipf:
            zipf.writestr("report.html", "<p>Never execute me.</p>")
            zipf.writestr("route-comparisons.csv", "route\n")
            zipf.writestr("snapshot.json", self.snapshot if snapshot is None else snapshot)
            zipf.writestr("study.json", json.dumps(self.study if study is None else study))
            if extra:
                zipf.writestr(extra, "unexpected")

    def test_valid(self):
        self.archive()
        study, snapshot, csv, digest = read_report(self.path)
        self.assertEqual(study, self.study)
        self.assertEqual(snapshot, self.study["snapshot"])
        self.assertEqual(digest, self.study["checksum"])
        self.assertEqual(csv, "route\n")

    def test_byte_change(self):
        self.archive(snapshot=self.snapshot + b" ")
        with self.assertRaisesRegex(ValueError, "fingerprint"):
            read_report(self.path)

    def test_embedded_change(self):
        self.study["snapshot"]["rows"][0]["miles"] = "13"
        self.archive()
        with self.assertRaisesRegex(ValueError, "Embedded"):
            read_report(self.path)

    def test_extra_path(self):
        self.archive(extra="../unsafe")
        with self.assertRaisesRegex(ValueError, "exactly"):
            read_report(self.path)
        self.assertFalse((self.path.parent.parent / "unsafe").exists())

    def test_duplicate_json(self):
        duplicate = b'{"rows":[],"rows":[]}'
        self.archive(snapshot=duplicate)
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            read_report(self.path)

    def test_boolean_not_number(self):
        self.assertFalse(same_json({"x": True}, {"x": 1}))
        self.assertTrue(same_json({"x": 1}, {"x": 1.0}))


if __name__ == "__main__":
    unittest.main()

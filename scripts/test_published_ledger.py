"""Corrupt disposable copies and require the publishing gate to stop."""
import gzip
import importlib.util
import json
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory
import unittest

spec = importlib.util.spec_from_file_location('ledger', Path(__file__).with_name('verify-published-ledger.py'))
ledger = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ledger)


class LedgerCheck(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.data = Path(tmp.name) / 'data'
        shutil.copytree(Path(__file__).resolve().parents[1] / 'public/data', self.data)
        self.table = self.data / 'published-comparisons.json.gz'

    def edit_table(self, change):
        table = json.loads(gzip.decompress(self.table.read_bytes()))
        change(table)
        self.table.write_bytes(gzip.compress(json.dumps(table).encode(), compresslevel=1))

    def test_different_browser_payload(self):
        (self.data / 'snapshot.json.gz').write_bytes(gzip.compress(b'{}'))
        with self.assertRaisesRegex(ValueError, 'compressed snapshot'):
            ledger.verify(self.data)

    def test_wrong_digest_file(self):
        (self.data / 'snapshot.sha256').write_text('0' * 64)
        with self.assertRaisesRegex(ValueError, 'fingerprint'):
            ledger.verify(self.data)

    def test_changed_unrelated_segment(self):
        (self.data / 'raw/segment-speeds.json.gz').write_bytes(gzip.compress(b'[]'))
        with self.assertRaisesRegex(ValueError, 'segment-speeds'):
            ledger.verify(self.data)

    def test_ambiguous_json(self):
        for value in (b'{"x":0,"x":1}', b'{"x":NaN}', b'{"x":1e500}'):
            with self.subTest(value=value), self.assertRaises(ValueError):
                ledger.strict_json(value)

    def test_relabelled_lookup_key(self):
        self.edit_table(lambda table: table['keyFields'].reverse())
        with self.assertRaisesRegex(ValueError, 'schema'):
            ledger.verify(self.data)

    def test_numeric_boolean_is_rejected(self):
        def replace(table):
            row = table['comparisons']['1/All/3/0/before_after'][0]
            row[0] = int(row[0])
        self.edit_table(replace)
        with self.assertRaisesRegex(ValueError, 'eligible'):
            ledger.verify(self.data)

    def test_incomplete_panel_cannot_report_a_zero(self):
        def replace(table):
            for row in table['comparisons']['1/All/3/0/before_after']:
                if row[1].startswith('Incomplete panel'):
                    self.assertIsNone(row[4])
                    row[4] = 0
                    return
            self.fail('The frozen edition should include missing service windows')
        self.edit_table(replace)
        with self.assertRaisesRegex(ValueError, 'rawPercent'):
            ledger.verify(self.data)

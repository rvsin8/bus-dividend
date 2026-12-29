import hashlib
import tempfile
import unittest
from pathlib import Path
from xml.etree import ElementTree

from render_m15_dispatch import AFTER, BEFORE, FROZEN, aggregate, observations, render


class DispatchLedgerTest(unittest.TestCase):
    def test_frozen_source_and_visible_ledger(self):
        path = Path('public/data/snapshot.json')
        self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), FROZEN)
        months = observations(path)
        before, after = aggregate(months, BEFORE), aggregate(months, AFTER)
        self.assertAlmostEqual(before[0], 164668.92159748077, places=6)
        self.assertAlmostEqual(before[1], 21595.241949260235, places=6)
        self.assertAlmostEqual(after[0], 151891.55617046356, places=6)
        self.assertAlmostEqual(after[1], 20437.780556976795, places=6)
        self.assertAlmostEqual(before[2], 7.625240874095494)
        self.assertAlmostEqual(after[2], 7.431900726549914)
        svg = render(months)
        self.assertEqual(svg, render(months))
        self.assertEqual(svg, Path('docs/figures/m15-dispatch-ledger.svg').read_text())
        root = ElementTree.fromstring(svg)
        visible = ' '.join(root.itertext())
        self.assertIn('7.63 mph', visible)
        self.assertIn('7.43 mph', visible)
        self.assertIn('-2.5%', visible)
        self.assertEqual(visible.count('NOT IN'), 3)
        self.assertIn('Not evidence that enforcement caused the decline', visible)
        self.assertIn('prior ABLE 7 Oct 2019', visible)

    def test_modified_snapshot_fails_closed(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'altered.json'
            path.write_bytes(Path('public/data/snapshot.json').read_bytes() + b' ')
            with self.assertRaisesRegex(ValueError, 'Unexpected frozen snapshot'):
                observations(path)


if __name__ == '__main__':
    unittest.main()

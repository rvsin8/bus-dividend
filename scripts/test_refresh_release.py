import copy
import gzip
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('refresh_release', Path(__file__).with_name('refresh-release.py'))
release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(release)


class GuardedRefreshTests(unittest.TestCase):
    def test_existing_output_is_preserved(self):
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp) / 'old.tar.gz'
            output.write_bytes(b'previous release')
            with self.assertRaises(FileExistsError):
                release.refresh(output, existing=True)
            self.assertEqual(output.read_bytes(), b'previous release')

    def test_checksum_and_geometry_are_required(self):
        with tempfile.TemporaryDirectory() as tmp:
            data = Path(tmp) / 'data'
            shutil.copytree(release.ROOT / 'public/data', data)
            (data / 'boroughs.json').write_text('{"type":"FeatureCollection","features":[]}')
            with self.assertRaisesRegex(ValueError, 'borough geometry'):
                release.validate_files(data)
            (data / 'snapshot.sha256').write_text('0' * 64)
            with self.assertRaisesRegex(ValueError, 'checksum'):
                release.validate_files(data)

    def test_original_source_bytes_are_required(self):
        with tempfile.TemporaryDirectory() as tmp:
            data = Path(tmp) / 'data'
            shutil.copytree(release.ROOT / 'public/data', data)
            (data / 'raw/monthly-speeds.json.gz').write_bytes(gzip.compress(b'[]'))
            with self.assertRaisesRegex(ValueError, 'Pinned source bytes have changed: monthly-speeds'):
                release.validate_files(data)

    def test_failed_oracle_leaves_no_output(self):
        def checked_step(stage, args, env):
            if args[0:2] == ['python3', 'scripts/coverage_oracle.py']:
                raise subprocess.CalledProcessError(1, args)
        with tempfile.TemporaryDirectory() as tmp, patch.object(release, 'run', side_effect=checked_step):
            output = Path(tmp) / 'withheld.tar.gz'
            with self.assertRaises(subprocess.CalledProcessError):
                release.refresh(output, existing=True)
            self.assertEqual(list(Path(tmp).iterdir()), [])

    def test_failed_browser_oracle_also_leaves_no_output(self):
        from coverage_oracle import build_oracle

        def checked_step(stage, args, env):
            if args[0:2] == ['python3', 'scripts/coverage_oracle.py']:
                Path(env['ORACLE_FILE']).write_text(json.dumps(build_oracle(stage / 'public/data')))
            elif args == ['npm', 'run', 'build']:
                output = stage / 'out/data'
                output.mkdir(parents=True)
                (stage / 'out/index.html').write_text('<title>Isolated test fixture</title>')
                (output / 'snapshot.json.gz').write_bytes(gzip.compress((stage / 'public/data/snapshot.json').read_bytes()))
            elif args[0:2] == ['python3', 'scripts/verify-published-ledger.py']:
                oracle = json.loads(Path(env['ORACLE_FILE']).read_bytes())
                Path(args[-1]).write_text(json.dumps({'passed': True, 'snapshotSha256': oracle['snapshotSha256'],
                                                     'routes': len(oracle['routes'])}))
            elif args == ['npm', 'run', 'test:route-proof']:
                raise subprocess.CalledProcessError(1, args)
        with tempfile.TemporaryDirectory() as tmp, patch.object(release, 'run', side_effect=checked_step):
            output = Path(tmp) / 'withheld.tar.gz'
            with self.assertRaises(subprocess.CalledProcessError):
                release.refresh(output, existing=True)
            self.assertEqual(list(Path(tmp).iterdir()), [])

    def test_browser_receipts_require_every_measurement_and_exact_build(self):
        oracle = {'snapshotSha256': 's', 'comparable': ['M15+'],
                  'routes': {'M15+': {'coverage': 'available', 'requiredThrough': '2024-11'}}}
        receipt = {'passed': True, 'engine': 'webkit', 'browserVersion': 'fixture', 'sourceSha256': 's',
                   'staticSHA256': 'p', 'allRouteCount': 1, 'pageErrors': [],
                   'coverage': [{'route': 'M15+', 'status': 'available', 'through': '2024-11'}],
                   'partialWindow': {'displayExportAndPNGVerified': True},
                   'routes': {'M15+': {'passed': True, 'controls': True, 'recovery': {'verified': True},
                                       'before_after': {'exact': True}, 'year_matched': {'exact': True}}}}
        release.require_receipt(receipt, oracle, 'webkit', 'p')
        for edit in ({'routes': {}}, {'staticSHA256': 'other'}, {'pageErrors': ['render exception']},
                     {'sourceSha256': 'wrong'}, {'partialWindow': {}}, {'coverage': []}, {'engine': 'chromium'}):
            with self.subTest(edit=edit), self.assertRaises(ValueError):
                release.require_receipt({**receipt, **edit}, oracle, 'webkit', 'p')
        for key in ('year_matched', 'before_after', 'recovery'):
            incomplete = copy.deepcopy(receipt)
            incomplete['routes']['M15+'][key] = {}
            with self.subTest(key=key), self.assertRaises(ValueError):
                release.require_receipt(incomplete, oracle, 'webkit', 'p')

    def test_network_reconfirmation_separates_catalog_counters_from_source_values(self):
        original = json.loads((release.ROOT / 'public/data/source-manifest.json').read_bytes())
        fresh = copy.deepcopy(original)
        fresh['pulls'][0]['sha256'] = 'catalog counters changed'
        release.compare_online_inputs(original, fresh)
        item = next(r for r in fresh['pulls'] if r['label'] == 'monthly-speeds')
        item['sha256'] = 'observations changed'
        with self.assertRaisesRegex(ValueError, 'monthly-speeds'):
            release.compare_online_inputs(original, fresh)

    def test_handoff_update_allows_documentation_and_rejects_runtime_changes(self):
        import zipfile
        with tempfile.TemporaryDirectory() as tmp:
            stage = Path(tmp)
            exported = stage / 'out'
            exported.mkdir()
            (exported / 'index.html').write_text('stable')
            (stage / 'scripts').mkdir()
            shutil.copy(release.ROOT / 'scripts/static-fingerprint.py', stage / 'scripts')
            old = exported / release.HANDOFF
            new = stage / 'public' / release.HANDOFF
            for p in (old, new):
                p.parent.mkdir(parents=True)
                with zipfile.ZipFile(p, 'w') as z:
                    z.writestr('bus-dividend/app/page.tsx', b'original')
                    z.writestr('bus-dividend/docs/notes.md', b'old' if p == old else b'new')
            with patch.object(release, 'run'):
                eq = release.refresh_handoff(stage, exported, {})
                self.assertNotEqual(eq['testedStaticSHA256'], eq['packagedStaticSHA256'])
                self.assertEqual(len(eq['changedSourceMembers']), 1)
                with zipfile.ZipFile(new, 'w') as z:
                    z.writestr('bus-dividend/app/page.tsx', b'different')
                with self.assertRaisesRegex(ValueError, 'runtime file changed'):
                    release.refresh_handoff(stage, exported, {})

    def test_fingerprint_covers_nested_names_and_bytes(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / 'index.html').write_text('initial')
            file = root / 'nested.js'
            file.write_bytes(b'one')
            def fingerprint():
                return subprocess.check_output(['python3', str(release.ROOT / 'scripts/static-fingerprint.py'), tmp])
            before = fingerprint()
            file.write_bytes(b'two')
            changed = fingerprint()
            self.assertNotEqual(before, changed)
            file.rename(root / 'different.js')
            self.assertNotEqual(changed, fingerprint())


if __name__ == '__main__':
    unittest.main()

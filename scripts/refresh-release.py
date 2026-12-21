"""Stage pinned source, test the complete static candidate and write a new archive atomically."""
import argparse
import gzip
import hashlib
import json
import os
import re
from pathlib import Path
import shutil
import socket
import subprocess
import tarfile
import tempfile
import zipfile

from fetch_data import fetch_snapshot, verify_pins

ROOT = Path(__file__).resolve().parents[1]
ENGINES = ('chromium', 'webkit')
HANDOFF = Path('engineering/bus-dividend-nextjs-source.zip')
BUILD_SCRIPTS = ('prepare-data.mjs', 'precompute-findings.mjs', 'route-social.py', 'finalize-export.mjs')


def validate_files(directory):
    payload = (directory / 'snapshot.json').read_bytes()
    fingerprint = hashlib.sha256(payload).hexdigest()
    if fingerprint != (directory / 'snapshot.sha256').read_text().strip():
        raise ValueError('Snapshot checksum does not match the data')
    data = json.loads(payload)
    for field in ('speed_rows', 'events', 'segments', 'study_routes'):
        if not data.get(field):
            raise ValueError('Missing source records: ' + field)
    checks = data['validation']
    if checks['duplicate_keys'] or checks['mileage_hour_ratio_verified'] != len(data['speed_rows']):
        raise ValueError('Unverified or duplicate speed observations')
    geo = json.loads((directory / 'boroughs.json').read_text())
    if geo.get('type') != 'FeatureCollection' or not geo.get('features'):
        raise ValueError('Missing borough geometry')
    return verify_pins(directory)


def run(stage, args, env):
    subprocess.run(args, cwd=stage, env=env, check=True)


def require_receipt(receipt, oracle, engine, static_hash):
    roster = set(oracle['comparable'])
    expected_coverage = {route: (r['coverage'], r['requiredThrough']) for route, r in oracle['routes'].items()}
    rows = receipt.get('coverage', [])
    coverage = {r['route']: (r['status'], r['through']) for r in rows}
    if (receipt.get('passed') is not True or receipt.get('engine') != engine or not receipt.get('browserVersion')
            or receipt.get('sourceSha256') != oracle['snapshotSha256'] or receipt.get('staticSHA256') != static_hash
            or receipt.get('pageErrors') != [] or receipt.get('allRouteCount') != len(roster)
            or set(receipt.get('routes', {})) != roster or set(receipt.get('unavailable', {})) != set(expected_coverage) - roster
            or coverage != expected_coverage or len(rows) != len(coverage)
            or receipt.get('partialWindow', {}).get('displayExportAndPNGVerified') is not True):
        raise ValueError(f'Incomplete or mismatched {engine} route proof')
    for route, result in receipt['routes'].items():
        if (result.get('passed') is not True or result.get('controls') is not True
                or result.get('recovery', {}).get('verified') is not True
                or result.get('before_after', {}).get('exact') is not True
                or result.get('year_matched', {}).get('exact') is not True):
            raise ValueError(f'Incomplete {engine} route proof for {route}')

    for route, result in receipt.get('unavailable', {}).items():
        if (result.get('passed') is not True or result.get('reason') != expected_coverage[route][0]
                or any(result.get(method, {}).get('exact') is not True for method in ('before_after', 'year_matched'))):
            raise ValueError(f'Incomplete {engine} unavailable-route proof for {route}')


def test_only(name):
    return bool(re.search(r'\.(?:test|spec)\.(?:[cm]?[jt]sx?)$', name))


def check_built_source(stage, exported):
    """A separately tested export must carry the runtime inputs from this exact source tree."""
    files = [stage / name for name in ('package.json', 'package-lock.json', 'next.config.mjs', 'tsconfig.json', 'tsconfig.app.json')]
    files.extend(stage / 'scripts' / name for name in BUILD_SCRIPTS)
    for name in ('app', 'components', 'lib', 'public/data', 'public/fonts', 'public/type-study'):
        files.extend(p for p in (stage / name).rglob('*') if p.is_file() and not test_only(p.name))
    files.extend(p for p in (stage / 'public').iterdir() if p.is_file())
    with zipfile.ZipFile(exported / HANDOFF) as zipped:
        for source in files:
            relative = source.relative_to(stage)
            if zipped.read('bus-dividend/' + relative.as_posix()) != source.read_bytes():
                raise ValueError(f'Embedded release source differs: {relative}')
            if relative.parts[0] == 'public' and (exported / relative.relative_to('public')).read_bytes() != source.read_bytes():
                raise ValueError(f'Built public asset differs: {relative}')


def static_digest(stage, exported, without_handoff=False):
    command = ['python3', 'scripts/static-fingerprint.py', str(exported)]
    if without_handoff:
        command.append('--without-source-handoff')
    return subprocess.check_output(command, cwd=stage, text=True).strip()


def refresh_handoff(stage, exported, env):
    """Allow reviewed assurance/documentation changes only, with a byte-level delta receipt."""
    def members(file):
        with zipfile.ZipFile(file) as archive:
            if len(archive.namelist()) != len(set(archive.namelist())):
                raise ValueError('Duplicate source archive members')
            return {name: hashlib.sha256(archive.read(name)).hexdigest() for name in archive.namelist()}

    path = exported / HANDOFF
    before = members(path)
    application_hash = static_digest(stage, exported, without_handoff=True)
    tested_hash = static_digest(stage, exported)
    run(stage, ['python3', 'scripts/package_source.py'], env)
    regenerated = stage / 'public' / HANDOFF
    after = members(regenerated)
    changed = []
    for name in sorted(before.keys() | after.keys()):
        if before.get(name) == after.get(name):
            continue
        relative = Path(name).relative_to('bus-dividend')
        if not (relative.parts[0] in ('docs', 'tests') or relative.as_posix() in ('README.md', 'SOURCES.md')
                or (relative.parts[0] in ('app','lib','components') and test_only(relative.name))
                or (relative.parts[0] == 'scripts' and relative.name not in BUILD_SCRIPTS)):
            raise ValueError(f'Unverified runtime file changed in downloadable source: {relative}')
        changed.append({'file': name, 'old': before.get(name), 'new': after.get(name)})
    shutil.copyfile(regenerated, path)
    if static_digest(stage, exported, without_handoff=True) != application_hash:
        raise ValueError('A served file other than the downloadable source archive changed')
    return {'testedStaticSHA256': tested_hash, 'packagedStaticSHA256': static_digest(stage, exported),
            'allFilesExceptSourceZipSHA256': application_hash, 'changedSourceMembers': changed}


def compare_online_inputs(pinned, fresh):
    # Catalog counters (for example, view counts) change when read. All source columns,
    # update dates, observation response bytes and row counts must still match.
    old = {r['label']: r for r in pinned['pulls']}
    new = {r['label']: r for r in fresh['pulls']}
    if old.keys() != new.keys() or pinned['datasets'] != fresh['datasets']:
        raise ValueError('Official source roster, schema or update date changed since the pinned pull')
    for label, previous in old.items():
        fields = ['dataset_id', 'query_url', 'rows', 'source_schema', 'source_updated_at', 'title']
        if not label.endswith('-schema'):
            fields.append('sha256')
        if any(previous[field] != new[label][field] for field in fields):
            raise ValueError(f'Official input changed since browser verification: {label}')


def refresh(output, existing=False, staged_data=None, tested_build=None, proofs=None, confirm_online=False, upstream_check=None, update_handoff=False):
    output = output.resolve()
    if output.exists() or output.is_symlink():
        raise FileExistsError('Choose a new output file; existing builds are preserved')
    if ROOT == output.parent or ROOT in output.parents:
        raise ValueError('Choose an output path outside the source checkout')
    if not output.parent.is_dir():
        raise ValueError('Output parent directory does not exist')
    if bool(tested_build) != bool(proofs) or (tested_build and not (existing or staged_data)):
        raise ValueError('Reusing proofs requires --tested-build, --proofs and an explicit pinned data source')
    if update_handoff and not tested_build:
        raise ValueError('--update-handoff requires a separately tested static build')
    if existing and staged_data:
        raise ValueError('Select one pinned data source')
    if (confirm_online or upstream_check) and not (existing or staged_data):
        raise ValueError('Upstream reconfirmation applies to a committed or previously fetched input')
    if confirm_online and upstream_check:
        raise ValueError('Select one upstream reconfirmation mode')
    commit = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip()
    with tempfile.TemporaryDirectory(dir=output.parent, prefix='.bus-refresh-') as work:
        temp = Path(work)
        stage = temp / 'source'
        stage.mkdir()
        tree = temp / 'source.tar'
        subprocess.run(['git', 'archive', commit, '-o', str(tree)], cwd=ROOT, check=True)
        with tarfile.open(tree) as archive:
            archive.extractall(stage, filter='data')
        deps = ROOT / 'node_modules'
        if not deps.is_dir():
            raise ValueError('Run npm ci in the pinned source checkout first')
        (stage / 'node_modules').symlink_to(deps, target_is_directory=True)
        data = stage / 'public/data'
        if not existing:
            shutil.rmtree(data)  # Disposable git-archive checkout only.
            if staged_data:
                shutil.copytree(staged_data, data)
            else:
                fetch_snapshot(data)
        source_hash = validate_files(data)
        evidence = temp / 'evidence'
        evidence.mkdir()
        reconfirmation = None
        if confirm_online or upstream_check:
            current = Path(upstream_check) if upstream_check else temp / 'fresh-check'
            if confirm_online:
                fetch_snapshot(current)
            else:
                validate_files(current)
            fresh_manifest = current / 'source-manifest.json'
            official = json.loads(fresh_manifest.read_bytes())
            compare_online_inputs(json.loads((data / 'source-manifest.json').read_bytes()), official)
            reconfirmation = {'completedAt': official['queriesCompletedAt'], 'responses': len(official['pulls']),
                              'manifestSHA256': hashlib.sha256(fresh_manifest.read_bytes()).hexdigest()}

            shutil.copyfile(fresh_manifest, evidence / 'fresh-network-manifest.json')
            # Preserve exact catalog bytes too; their view counters may differ from the original pull.
            shutil.copytree(current / 'raw', evidence / 'fresh-network-raw')
        with socket.socket() as available:
            available.bind(('127.0.0.1', 0))
            port = available.getsockname()[1]
        env = {**os.environ, 'QA_PORT': str(port), 'QA_PREVIEW_LOG': str(temp / 'preview.log'), 'QA_DIRECTORY': 'out',
               'ENGINE': 'chromium', 'ROUTE_PROOF_DIR': str(evidence), 'COVERAGE_QA_DIR': str(evidence),
               'ORACLE_FILE': str(evidence / 'source-oracle.json'), 'NODE_OPTIONS': '--max-old-space-size=384'}
        for key in ('BASE_URL', 'QA_MODE', 'ORACLE_ROUTES', 'ORACLE_NO_PARTIAL'):
            env.pop(key, None)
        run(stage, ['python3', 'scripts/coverage_oracle.py', '--data', str(data), '--output', env['ORACLE_FILE']], env)
        oracle = json.loads(Path(env['ORACLE_FILE']).read_bytes())
        if oracle['snapshotSha256'] != source_hash or not oracle['comparable']:
            raise ValueError('No verified route comparisons match the staged inputs')
        run(stage, ['npm', 'run', 'prebuild'], env)
        run(stage, ['python3', 'scripts/route-social.py'], env)
        exported = stage / 'out'
        equivalence = None
        if tested_build:
            shutil.copytree(tested_build, exported)  # Freeze the exact static tree used by both engines.
            check_built_source(stage, exported)
            if update_handoff:
                equivalence = refresh_handoff(stage, exported, env)
                (evidence / 'source-handoff-equivalence.json').write_text(json.dumps(equivalence, indent=2) + '\n')
        else:
            run(stage, ['python3', 'scripts/package_source.py'], env)
            run(stage, ['npm', 'run', 'build'], env)
        if gzip.decompress((exported / 'data/snapshot.json.gz').read_bytes()) != (data / 'snapshot.json').read_bytes():
            raise ValueError('Built snapshot differs from its verified input')
        ledger_path = evidence / 'published-ledger.json'
        run(stage, ['python3', 'scripts/verify-published-ledger.py', '--data', str(exported / 'data'), '--output', str(ledger_path)], env)
        ledger = json.loads(ledger_path.read_bytes())
        if ledger.get('passed') is not True or ledger['snapshotSha256'] != source_hash or ledger['routes'] != len(oracle['routes']):
            raise ValueError('Published ledger differs from the staged source')
        static_hash = static_digest(stage, exported)
        run(stage, ['npm', 'run', 'test:route-proof'], env)
        old_proof = json.loads((evidence / 'chromium-route-proof.json').read_bytes())
        if not old_proof.get('passed') or old_proof['checksum'] != source_hash:
            raise ValueError('M15 proof does not match the staged snapshot')
        for engine in ENGINES:
            receipt = evidence / f'{engine}-routes.json'
            if proofs:
                shutil.copyfile(Path(proofs) / receipt.name, receipt)
            else:
                run(stage, ['node', 'scripts/verify-coverage-routes.mjs'], {**env, 'ENGINE': engine})
            require_receipt(json.loads(receipt.read_bytes()), oracle, engine, equivalence['testedStaticSHA256'] if equivalence else static_hash)
        final_hash = static_digest(stage, exported)
        if static_hash != final_hash:
            raise ValueError('Static candidate changed during verification')
        meta = temp / 'refresh-result.json'
        meta.write_text(json.dumps({'sourceCommit': commit, 'sourceSHA256': source_hash, 'staticSHA256': static_hash,
            'input': 'committed' if existing else 'previously-fetched' if staged_data else 'network',
            'networkRefresh': not (existing or staged_data), 'upstreamReconfirmed': bool(reconfirmation), 'upstreamCheck': reconfirmation, 'registerRoutes': len(oracle['routes']),
            'comparableRoutes': len(oracle['comparable']), 'engines': list(ENGINES), 'proofsReused': bool(proofs),
            'sourceHandoffUpdated': bool(equivalence), 'publishedLedger': ledger,
            'proof': old_proof}, indent=2) + '\n')
        artifact = temp / 'verified.tar.gz'
        with tarfile.open(artifact, 'w:gz') as package:
            package.add(exported, arcname='out')
            package.add(evidence, arcname='evidence')
            package.add(meta, arcname='refresh-result.json')
        os.link(artifact, output)
        print('Verified candidate at', output)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', required=True, type=Path, help='New .tar.gz outside the checkout')
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--existing', action='store_true', help='Use the committed pinned observations')
    mode.add_argument('--staged-data', type=Path, help='Use the specified network pull in its pinned data directory')
    parser.add_argument('--tested-build', type=Path, help='Package the exact export tested in both browsers')
    parser.add_argument('--proofs', type=Path, help='Both complete route receipts for that exact export')
    parser.add_argument('--update-handoff', action='store_true', help='Allow assurance-only source ZIP updates with a byte-level equivalence record')
    confirmation = parser.add_mutually_exclusive_group()
    confirmation.add_argument('--upstream-check', type=Path, help='Verify and archive a separately completed live reconfirmation of the pinned observations')
    confirmation.add_argument('--confirm-online', action='store_true', help='Re-pull all official observations and verify they still match the pinned input')
    args = parser.parse_args()
    refresh(args.output, args.existing, args.staged_data, args.tested_build, args.proofs, args.confirm_online, args.upstream_check, args.update_handoff)

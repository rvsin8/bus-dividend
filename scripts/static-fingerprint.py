"""Fingerprint every path and byte in a candidate static export, including its source handoff."""
import hashlib
from pathlib import Path
import sys


HANDOFF = 'engineering/bus-dividend-nextjs-source.zip'


def fingerprint(directory, without_handoff=False):
    directory = Path(directory)
    if not (directory / 'index.html').is_file():
        raise ValueError('Missing static index.html')
    digest = hashlib.sha256()
    for item in sorted(directory.rglob('*')):
        if item.is_symlink():
            raise ValueError(f'Unexpected symlink in static export: {item}')
        if item.is_file():
            relative = item.relative_to(directory).as_posix()
            if without_handoff and relative == HANDOFF:
                continue
            name = relative.encode('utf8')
            digest.update(len(name).to_bytes(4, 'big'))
            digest.update(name)
            with item.open('rb') as stream:
                digest.update(hashlib.file_digest(stream, 'sha256').digest())
    return digest.hexdigest()


if __name__ == '__main__':
    print(fingerprint(sys.argv[1], '--without-source-handoff' in sys.argv[2:]))

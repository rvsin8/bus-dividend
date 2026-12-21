"""Check the identity of a private published edition using origin-scoped access."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sys
from urllib.error import HTTPError
from urllib.parse import urljoin, urlsplit
from urllib.request import build_opener, HTTPRedirectHandler, Request


class NoRedirects(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def sha(data):
    return hashlib.sha256(data).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('build', type=Path)
    parser.add_argument('receipt', type=Path)
    args = parser.parse_args()
    print('Ready for hidden Site access.', flush=True)
    settings = json.loads(sys.stdin.readline())
    url = settings['url'].rstrip('/') + '/'
    origin = urlsplit(url)
    assert origin.scheme == 'https' and settings['token']
    opener = build_opener(NoRedirects())
    def fetch(relative, private=True):
        target = urljoin(url, relative)
        dest = urlsplit(target)
        assert (dest.scheme, dest.netloc) == (origin.scheme, origin.netloc)
        headers = {'Accept-Encoding': 'identity'}
        if private:
            headers['OAI-Sites-Authorization'] = 'Bearer ' + settings['token']
        with opener.open(Request(target, headers=headers), timeout=60) as response:
            assert response.status == 200
            return response.read()
    page_pattern = rb'/_next/static/chunks/app/page-[a-f0-9]+\.js'
    try:
        anonymous = fetch('', False)
        assert not re.search(page_pattern, anonymous), 'The anonymous request served the private application.'
        anonymous_status = 200
    except HTTPError as error:
        assert error.code in (301, 302, 303, 307, 308, 401, 403)
        anonymous_status = error.code
    local_page = (args.build/'index.html').read_bytes()
    page = re.search(page_pattern, local_page).group().decode()
    assert re.search(page_pattern, fetch('')).group().decode() == page
    assets = {}
    for item in [page.lstrip('/'), 'data/snapshot.json', 'data/snapshot.json.gz',
                 'data/published-comparisons.json.gz']:
        local = args.build/item
        if not local.exists():
            continue
        expected = sha(local.read_bytes())
        assert sha(fetch(item)) == expected, 'Published asset differs: ' + item
        assets[item] = expected
    assert 'data/snapshot.json' in assets
    result = {'url': url, 'anonymousStatus': anonymous_status, 'anonymousAppServed': False,
              'pageAsset': page, 'assetSha256': assets, 'passed': True}
    args.receipt.parent.mkdir(parents=True, exist_ok=True)
    args.receipt.write_text(json.dumps(result, indent=2)+'\n')
    print(json.dumps(result))


if __name__ == '__main__':
    main()

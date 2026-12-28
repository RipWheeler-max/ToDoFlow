"""Check the same release in the staging directory and via public downloads."""
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
from urllib.parse import urljoin, urlparse

HOME = 'https://todoflow-next.teal-quail-5634.chatgpt.site/'
FORMATS = {
    'win': ('Windows', 'ToDoFlow-Windows-x64-{}.zip'),
    'mac': ('macOS', 'ToDoFlow-macOS-arm64-{}.zip'),
    'apk': ('Android', 'ToDoFlow-Android-{}.apk'),
}

def get(url):
    return subprocess.check_output([
        'curl', '-q', '-fsSL', '--max-time', '90', '--retry', '3',
        '--retry-all-errors', '--proto', '=http,https', '--proto-redir', '=https', url
    ])

def check(version, expected, read):
    if not re.fullmatch(r'\d+\.\d+\.\d+', version) or expected.get('version') != version:
        raise ValueError('Release version differs from client')
    if set(expected['packages']) != set(FORMATS):
        raise ValueError('Missing or unexpected platform')
    if json.loads(read('release.json')) != expected:
        raise ValueError('Published release differs from local manifest')
    page = read('index.html').decode('utf-8')
    cards = re.findall(r'<article\b[^>]*>(.*?)</article>', page, re.S)
    links = r'class="download"[^>]*href="([^"]+)"'
    if len(re.findall(links, page)) != len(FORMATS):
        raise ValueError('Unexpected set of downloads')
    for key, (title, pattern) in FORMATS.items():
        package = expected['packages'][key]
        name = pattern.format(version)
        if package['file'] != name:
            raise ValueError('Wrong package name for ' + title)
        matching = [c for c in cards if f'<h2>{title}</h2>' in c]
        if (len(matching) != 1 or not re.search(r'<small>v' + re.escape(version) + r'(?=\s|<)', matching[0])
                or re.findall(links, matching[0]) != ['./files/' + name]):
            raise ValueError('Wrong version or link on ' + title + ' card')
        data = read('files/' + name)
        digest = hashlib.sha256(data).hexdigest()
        if not data or len(data) != package['size'] or digest != package['sha256']:
            raise ValueError('Invalid package ' + name)
        if f'<p>{name}</p><code>{digest}</code>' not in page:
            raise ValueError('Wrong checksum on page for ' + title)

def verify(base=HOME):
    base = base.rstrip('/') + '/'
    url = urlparse(base)
    if url.scheme != 'https' and not (url.scheme == 'http' and url.hostname in ('127.0.0.1', 'localhost')):
        raise ValueError('Use HTTPS or a local server')
    root = Path(__file__).resolve().parents[1]
    version = json.loads((root/'client/package.json').read_text(encoding='utf-8'))['version']
    manifest = root/'release'/('v' + version + '.json')
    if not manifest.is_file():
        raise SystemExit(f'Missing {manifest.name}. Build and verify the release packages first.')
    expected = json.loads(manifest.read_text(encoding='utf-8'))
    check(version, expected, lambda name: get(urljoin(base, '' if name == 'index.html' else name)))
    for package in expected['packages'].values():
        print('verified', urljoin(base, 'files/' + package['file']), package['size'])

if __name__=='__main__':
    verify(*sys.argv[1:])

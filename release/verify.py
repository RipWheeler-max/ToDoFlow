"""Download the actual files with a fresh anonymous curl session. Compare to signed-off local artifacts."""
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
from urllib.parse import urljoin, urlparse

def get(url):
    return subprocess.check_output([
        'curl', '-q', '-fsSL', '--max-time', '90', '--retry', '3',
        '--retry-all-errors', '--proto', '=http,https', url
    ])

def verify(base):
    base=base.rstrip('/')+'/'
    if urlparse(base).scheme!='https' and urlparse(base).hostname not in ('127.0.0.1','localhost'):
        raise ValueError("Use HTTPS or a local server")
    root=Path(__file__).resolve().parents[1]
    version=json.loads((root/'client/package.json').read_text())['version']
    expected=json.loads((root/'release'/('v'+version+'.json')).read_text())
    page=get(base).decode()
    manifest=json.loads(get(urljoin(base,'release.json')))
    if manifest!=expected:
        raise ValueError('Published release differs from local manifest')
    links=re.findall(r'class="download"[^>]*href="([^"]+)"',page)
    if sorted(links)!=sorted('./files/'+p['file'] for p in expected['packages'].values()):
        raise ValueError('Unexpected set of downloads')
    for p in expected['packages'].values():
        url=urljoin(base,'files/'+p['file'])
        data=get(url)
        if len(data)!=p['size'] or hashlib.sha256(data).hexdigest()!=p['sha256']:
            raise ValueError('Invalid package '+url+' ('+str(len(data))+' bytes)')
        print('verified',url,len(data),flush=True)
if __name__=='__main__':
    verify(sys.argv[1])

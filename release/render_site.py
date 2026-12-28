"""Update the homepage without repacking or changing an existing release."""
import hashlib
from html import escape
import json
import os
from pathlib import Path
import re
import shutil
from verify import check

def site_dist(root):
    site = Path(os.environ.get('TODOFLOW_SITE_DIR') or root/'website').resolve()
    identity = json.loads((site/'.openai/hosting.json').read_text(encoding='utf-8'))
    if identity.get('project_id') != 'appgprj_6b268929ad048191880a32a1751249e8':
        raise ValueError('Expected the existing ToDoFlow download site')
    dst = site/'dist'
    if dst.is_symlink() or any(f.is_symlink() for f in dst.rglob('*')):
        raise ValueError('Unexpected symlink in download site')
    return dst

def check_existing(dst, release):
    """Never downgrade a platform or replace previously distributed bytes."""
    version = tuple(map(int, release['version'].split('.')))
    for path in (dst/'files').glob('ToDoFlow-*'):
        suffix = re.search(r'-(\d+\.\d+\.\d+)\.(?:zip|apk)$', path.name)
        if suffix and tuple(map(int, suffix[1].split('.'))) > version:
            raise ValueError('Site has a newer download: ' + path.name)
    for record in release['packages'].values():
        path = dst/'files'/record['file']
        if path.exists() and hashlib.sha256(path.read_bytes()).hexdigest() != record['sha256']:
            raise ValueError('Already published with different bytes, bump version: ' + path.name)

def render():
    if not __debug__:
        raise RuntimeError('Release checks require assertions')
    root = Path(__file__).resolve().parents[1]
    version = json.loads((root/'client/package.json').read_text())['version']
    assert re.fullmatch(r'\d+\.\d+\.\d+',version)
    manifest = (root/f'release/v{version}.json').read_text()
    release = json.loads(manifest)
    table = release['packages']
    assert release['version']==version and set(table)=={'win','mac','apk'}
    dst = site_dist(root)
    check_existing(dst, release)
    web = root/'release/web'
    files = {k:v['file'] for k,v in table.items()}
    for m in table.values():
        assert Path(m['file']).name == m['file']
        package = dst/'files'/m['file']
        assert package.stat().st_size==m['size']
        assert hashlib.sha256(package.read_bytes()).hexdigest()==m['sha256']
    values = dict(files,version=version,winLabel='Windows x64 · ZIP',
        winHelp='完整解压 ZIP 后打开 ToDoFlow.exe，保留同目录的 DLL 和 agent 文件夹。需要 Microsoft Edge WebView2 运行时。当前为未签名的 Windows x64 体验版。',
        hashes=''.join('<p>'+escape(t['file'])+'</p><code>'+t['sha256']+'</code>' for t in table.values()))
    html = (web/'index.html').read_text(encoding='utf-8')
    for key,value in values.items():
        html=html.replace('{{'+key+'}}',value)
    assert '{{' not in html and html.count('class="download"')==3
    assert sorted(re.findall('href="./files/([^"]+)"',html))==sorted(files.values())
    pages = {'index.html':html.encode('utf-8'), 'release.json':manifest.encode('utf-8')}
    check(version, release, lambda name: pages[name] if name in pages else (dst/name).read_bytes())
    expected={'index.html','main.css','demo.js','icon.png','release.json'}|{'files/'+f for f in files.values()}
    # Preserve previously published links only for files pinned in a release manifest.
    for old in (root/'release').glob('v*.json'):
        if old.name=='v'+version+'.json':
            continue
        for record in json.loads(old.read_text())['packages'].values():
            name=record['file']
            assert Path(name).name==name
            path=dst/'files'/name
            if path.is_file():
                assert path.stat().st_size==record['size']
                assert hashlib.sha256(path.read_bytes()).hexdigest()==record['sha256']
                expected.add('files/'+name)
    unexpected = {f.relative_to(dst).as_posix() for f in dst.rglob('*') if f.is_file()} - expected
    if unexpected:
        raise ValueError('Review existing site files and release manifests before updating: ' + str(sorted(unexpected)))
    for name in ['demo.js','main.css']:
        shutil.copyfile(web/name,dst/name)
    shutil.copyfile(root/'client/public/icon.png',dst/'icon.png')
    for name, data in pages.items():
        (dst/name).write_bytes(data)
    check(version, release, lambda name: (dst/name).read_bytes())
    print('Verified',version,sorted(files.values()))

if __name__=='__main__':
    render()

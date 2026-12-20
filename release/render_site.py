"""Update the homepage without repacking or changing an existing release."""
import hashlib
from html import escape
import json
from pathlib import Path
import re
import shutil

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
    dst = root/'website/dist'
    web = root/'release/web'
    assert (dst.parent/'.openai/hosting.json').is_file()
    assert not dst.is_symlink() and not any(f.is_symlink() for f in dst.rglob('*'))
    files = {k:v['file'] for k,v in table.items()}
    for m in table.values():
        assert Path(m['file']).name == m['file']
        package = dst/'files'/m['file']
        assert package.stat().st_size==m['size']
        assert hashlib.sha256(package.read_bytes()).hexdigest()==m['sha256']
    values = dict(files,version=version,winLabel='Windows x64 · ZIP',
        winHelp='完整解压 ZIP 后打开 ToDoFlow.exe，保留同目录的 DLL 和 agent 文件夹。需要 Microsoft Edge WebView2 运行时。当前为未签名的 Windows x64 体验版。',
        hashes=''.join('<p>'+escape(t['file'])+'</p><code>'+t['sha256']+'</code>' for t in table.values()))
    html = (web/'index.html').read_text()
    for key,value in values.items():
        html=html.replace('{{'+key+'}}',value)
    assert '{{' not in html and html.count('class="download"')==3
    assert sorted(re.findall('href="./files/([^"]+)"',html))==sorted(files.values())
    for name in ['demo.js','main.css']:
        shutil.copyfile(web/name,dst/name)
    shutil.copyfile(root/'client/public/icon.png',dst/'icon.png')
    (dst/'index.html').write_text(html)
    (dst/'release.json').write_text(manifest)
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
    assert {f.relative_to(dst).as_posix() for f in dst.rglob('*') if f.is_file()}==expected
    print('Verified',version,sorted(files.values()))

if __name__=='__main__':
    render()

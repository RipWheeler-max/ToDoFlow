"""Create the static download site from the three checked release builds."""
from pathlib import Path
import hashlib, json, re, shutil, zipfile, struct
from html import escape
root=Path(__file__).resolve().parents[1]
web=root/'release/web'
out=root.parent/'outputs'
if not __debug__:
    raise RuntimeError("Release checks require Python assertions")
out.mkdir(exist_ok=True)
version=json.loads((root/'client/package.json').read_text())['version']
assert re.fullmatch(r'\d+\.\d+\.\d+',version)
assert version==json.loads((root/'client/src-tauri/tauri.conf.json').read_text())['version']
assert 'android:versionName="'+version+'"' in (root/'android/AndroidManifest.xml').read_text()
assert version in (web/'index.html').read_text()
dst=root/'website/dist'
mac=out/f'ToDoFlow-macOS-arm64-{version}.zip'
apkName=f'ToDoFlow-Android-{version}.apk'
apk=out/apkName
shutil.copyfile(root/'android/build'/apkName,apk)
build=root/'client/src-tauri/target/x86_64-pc-windows-gnu/release'
win=out/f'ToDoFlow-Windows-x64-{version}.zip'
exe=build/'todoflow-next.exe'
def check_pe(path):
 data=path.read_bytes()
 assert data[:2]==b'MZ'
 pe=struct.unpack_from('<I',data,60)[0]
 assert data[pe:pe+6]==b'PE\0\0d\x86',path
 if path.suffix=='.exe':
  assert struct.unpack_from('<H',data,pe+24+68)[0]==2
for f in [exe,build/'WebView2Loader.dll']:check_pe(f)
assert (build/'agent/server/sync/local/embedded.mjs').exists()
assert (build/'agent/server/client/dist/index.html').read_bytes()==(root/'client/dist/index.html').read_bytes()
with zipfile.ZipFile(win,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
    z.write(exe,'ToDoFlow/ToDoFlow.exe')
    z.write(build/'WebView2Loader.dll','ToDoFlow/WebView2Loader.dll')
    for f in sorted((build/'agent').rglob('*')):
        if f.is_file() and f.name!='.DS_Store':
            assert f.suffix in {'.json','.mjs','.js','.sql','.css','.html','.png','.webmanifest'}
            assert not f.is_symlink()
            z.write(f,'ToDoFlow/'+f.relative_to(build).as_posix())
    z.writestr(zipfile.ZipInfo('ToDoFlow/README.txt'), ('\ufeffToDoFlow '+version+' · Windows x64 体验版\r\n\r\n请完整解压再打开 ToDoFlow.exe。请保留同目录的 WebView2Loader.dll 和 agent 文件夹。\r\n运行需要 Microsoft Edge WebView2 Runtime。离线清单不需要 Node.js。使用本机账号服务或 Agent 需要 Node.js 22.23 或更高版本。\r\n体验版尚未经过 Windows 真机验收，未作 Windows 代码签名。请保留备份。反馈问题时请附系统版本、操作步骤、实际情况和预期结果。\r\n').encode())
files={'win':win,'mac':mac,'apk':apk}
table={}
for key,f in files.items():
    with zipfile.ZipFile(f) as z:
        assert z.testzip() is None
        names=z.namelist()
        assert not any(re.search(r'(^|/)(\.runtime|\.signing|\.git|\.env|\.openai)|\.(sqlite|p12|pass|pem|key|log)$',n) for n in names)
        assert len(set(names))==len(names)
        for n in names:
            assert not n.startswith('/') and '..' not in Path(n).parts, n
            contents=z.read(n)
            assert str(Path.home()).encode() not in contents, n
            assert not re.search(rb'-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----|gh[opsu]_[a-zA-Z0-9]{30,}',contents), n
        if key=='apk':
            assert {'AndroidManifest.xml','classes.dex','assets/index.html'}<=set(names)
            assert z.read('assets/index.html')==(root/'client/dist/ToDoFlow-Next.html').read_bytes()
        if key=='mac':assert 'ToDoFlow Next.app/Contents/MacOS/todoflow-next' in names
        if key=='win':assert 'ToDoFlow/ToDoFlow.exe' in names
    table[key]=dict(file=f.name,size=f.stat().st_size,sha256=hashlib.sha256(f.read_bytes()).hexdigest())
assert dst.parent.name=='website' and (dst.parent/'.openai/hosting.json').is_file()
dst.mkdir(parents=True,exist_ok=True)
(dst/'files').mkdir(exist_ok=True)
for f in files.values():shutil.copyfile(f,dst/'files'/f.name)
for name in ['demo.js','main.css']:shutil.copyfile(web/name,dst/name)
shutil.copyfile(root/'client/public/icon.png',dst/'icon.png')
values={k:f.name for k,f in files.items()}
values.update(version=version,winLabel='Windows x64 · ZIP',
    winHelp='完整解压 ZIP 后打开 ToDoFlow.exe，保留同目录的 DLL 和 agent 文件夹。需要 Microsoft Edge WebView2 运行时。当前为未签名的 Windows x64 体验版。',
    hashes=''.join('<p>'+escape(t['file'])+'</p><code>'+t['sha256']+'</code>' for t in table.values()))
html=(web/'index.html').read_text()
for key,value in values.items():html=html.replace('{{'+key+'}}',value)
assert '{{' not in html
assert html.count('class="download"')==3
assert sorted(re.findall('href="./files/([^"]+)"',html))==sorted(f.name for f in files.values())
(dst/'index.html').write_text(html)
manifest=json.dumps({'version':version,'packages':table},indent=2)+'\n'
(dst/'release.json').write_text(manifest)
(root/'release'/('v'+version+'.json')).write_text(manifest)
expected={'index.html','main.css','demo.js','icon.png','release.json'}|{'files/'+f.name for f in files.values()}
assert {f.relative_to(dst).as_posix() for f in dst.rglob('*') if f.is_file()}==expected
assert not any(f.is_symlink() for f in dst.rglob('*'))
print(manifest)

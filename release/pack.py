"""Create the static download site from the three checked release builds."""
from pathlib import Path
import hashlib, json, re, shutil, zipfile, struct, subprocess
from render_site import check_existing, render, site_dist
root=Path(__file__).resolve().parents[1]
subprocess.run(['node',str(root/'release/check-docs.mjs')],check=True)
subprocess.run(['node',str(root/'cloud/target.mjs'),'--release'],check=True)
origin=subprocess.check_output(['node','--input-type=module','-e',
    "import {targets} from './cloud/target.mjs';process.stdout.write(targets())"],cwd=root)
web=root/'release/web'
out=root.parent/'outputs'
if not __debug__:
    raise RuntimeError("Release checks require Python assertions")
out.mkdir(exist_ok=True)
version=json.loads((root/'client/package.json').read_text())['version']
assert re.fullmatch(r'\d+\.\d+\.\d+',version)
assert version==json.loads((root/'client/src-tauri/tauri.conf.json').read_text())['version']
assert 'android:versionName="'+version+'"' in (root/'android/AndroidManifest.xml').read_text(encoding='utf-8')
assert version in (web/'index.html').read_text(encoding='utf-8')
dst=site_dist(root)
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
# Cargo's incremental resource directory retains obsolete Vite files. Use
# the freshly staged agent, just as mac.sh does, and check both archives.
agent=root/'client/src-tauri/agent'
assert not agent.is_symlink()
assert (agent/'server/sync/local/embedded.mjs').is_file()
assert (agent/'server/client/dist/index.html').read_bytes()==(root/'client/dist/index.html').read_bytes()
def resources(folder):
    for f in sorted(folder.rglob('*')):
        assert not f.is_symlink(),f
        if f.is_file() and f.name!='.DS_Store':
            assert f.suffix in {'.json','.mjs','.js','.sql','.css','.html','.png','.webmanifest'},f
            yield f.relative_to(folder).as_posix(), f
staged=dict(resources(agent))
client_assets={str(f.relative_to(root/'client/dist/assets')) for f in (root/'client/dist/assets').rglob('*') if f.is_file()}
assert client_assets=={name.removeprefix('server/client/dist/assets/') for name in staged if name.startswith('server/client/dist/assets/')}
with zipfile.ZipFile(win,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
    z.write(exe,'ToDoFlow/ToDoFlow.exe')
    z.write(build/'WebView2Loader.dll','ToDoFlow/WebView2Loader.dll')
    for rel,f in staged.items():
        z.write(f,'ToDoFlow/agent/'+rel)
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
            assert b'todoflow-cloud.teal-quail-5634.chatgpt.site' not in contents,f'Legacy endpoint in {n}'
            assert str(Path.home()).encode() not in contents, n
            assert not re.search(rb'-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----|gh[opsu]_[a-zA-Z0-9]{30,}',contents), n
        if key=='apk':
            assert {'AndroidManifest.xml','classes.dex','assets/index.html'}<=set(names)
            assert z.read('assets/index.html')==(root/'client/dist/ToDoFlow-Next.html').read_bytes()
        if key!='apk':
            prefix='ToDoFlow/agent/' if key=='win' else 'ToDoFlow Next.app/Contents/Resources/agent/'
            assert {n[len(prefix):] for n in names if n.startswith(prefix) and not n.endswith('/')}==set(staged),key
            for rel,resource in staged.items():
                assert z.read(prefix+rel)==resource.read_bytes(),rel
        binaries={'mac':['ToDoFlow Next.app/Contents/MacOS/todoflow-next'],
            'win':['ToDoFlow/ToDoFlow.exe'],'apk':['classes.dex','assets/index.html']}
        for n in binaries[key]:
            assert origin+b'/' in z.read(n),f'Wrong service in {n}'
    table[key]=dict(file=f.name,size=f.stat().st_size,sha256=hashlib.sha256(f.read_bytes()).hexdigest())
release={'version':version,'packages':table}
check_existing(dst, release)
dst.mkdir(parents=True,exist_ok=True)
(dst/'files').mkdir(exist_ok=True)
for f in files.values():shutil.copyfile(f,dst/'files'/f.name)
manifest=json.dumps(release,indent=2)+'\n'
(root/'release'/('v'+version+'.json')).write_text(manifest)
render()
print(manifest)

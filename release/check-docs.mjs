import {readFileSync,existsSync} from 'node:fs'
import assert from 'node:assert/strict'
import {targets} from '../cloud/target.mjs'

const base=new URL('../',import.meta.url)
const read=file=>readFileSync(new URL(file,base),'utf8')
const version=JSON.parse(read('client/package.json')).version
assert.equal(JSON.parse(read('client/src-tauri/tauri.conf.json')).version,version)
assert.equal(read('client/src-tauri/Cargo.toml').match(/^version = "([^"]+)"/m)?.[1],version)
const android=JSON.parse(read('android/version.json'))
assert.match(android.version,/^\d+\.\d+\.\d+$/)
assert.ok(Number.isSafeInteger(android.code)&&android.code>0)
const manifest=read('android/AndroidManifest.xml')
assert.ok(manifest.includes('android:versionName="'+android.version+'"'),'Android versionName mismatch')
assert.ok(manifest.includes('android:versionCode="'+android.code+'"'),'Android versionCode mismatch')
assert.ok(read('client/src/useUpdates.tsx').includes('../../android/version.json'),'Android update checks need android/version.json')
assert.ok(read('client/src/AndroidHome.tsx').includes("settingsRow('versions'"),'Android update entry missing')
targets()
for(const file of ['README.md','CHANGELOG.md','docs/guide.md','docs/maintenance.md','cloud/README.md','ops/README.md','release/README.md','release/web/index.html','client/src/main.tsx']){
 const body=read(file)
 assert.ok(body.includes(version),file+' needs a '+version+' entry')
 if(['README.md','CHANGELOG.md','docs/guide.md','docs/maintenance.md','release/README.md'].includes(file)){
  assert.ok(body.includes(android.version),file+' needs Android '+android.version)
 }
 if(!file.endsWith('.md'))continue
 for(const [,path] of body.matchAll(/\]\(([^)]+)\)/g)){
   if(/^(https?:|#)/.test(path))continue
   assert.ok(existsSync(new URL(path.split('#')[0],new URL(file,base))),file+' broken link '+path)
 }
}
const releases=read('CHANGELOG.md').split('\n').filter(l=>l.startsWith('## '))
for(const current of [version,android.version]){
 assert.ok(releases.some(l=>l.startsWith('## '+current+' ')),current+' changelog entry missing')
}
assert.ok([version,android.version].some(v=>releases[0].startsWith('## '+v+' ')),'Latest changelog entry missing')
console.log('Version, local documentation links and cloud endpoints agree:',version,'/ Android',android.version,android.code)

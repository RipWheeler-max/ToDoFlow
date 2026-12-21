import {readFileSync,existsSync} from 'node:fs'
import assert from 'node:assert/strict'
import {targets} from '../cloud/target.mjs'

const base=new URL('../',import.meta.url)
const read=file=>readFileSync(new URL(file,base),'utf8')
const version=JSON.parse(read('client/package.json')).version
assert.equal(JSON.parse(read('client/src-tauri/tauri.conf.json')).version,version)
assert.equal(read('client/src-tauri/Cargo.toml').match(/^version = "([^"]+)"/m)?.[1],version)
assert.ok(read('android/AndroidManifest.xml').includes('android:versionName="'+version+'"'))
targets()
for(const file of ['README.md','CHANGELOG.md','docs/guide.md','docs/maintenance.md','cloud/README.md','ops/README.md','release/README.md','release/web/index.html','client/src/main.tsx','client/src/AndroidHome.tsx']){
 const body=read(file)
 assert.ok(body.includes(version),file+' needs a '+version+' entry')
 if(!file.endsWith('.md'))continue
 for(const [,path] of body.matchAll(/\]\(([^)]+)\)/g)){
   if(/^(https?:|#)/.test(path))continue
   assert.ok(existsSync(new URL(path.split('#')[0],new URL(file,base))),file+' broken link '+path)
 }
}
assert.ok(read('CHANGELOG.md').split('\n').find(l=>l.startsWith('## '))?.startsWith('## '+version+' '),'Latest changelog entry missing')
console.log('Version, local documentation links and cloud endpoints agree:',version)

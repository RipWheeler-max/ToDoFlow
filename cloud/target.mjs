// Switch all native trust anchors and the download site together, before building.
import {readFileSync, writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'

const root=fileURLToPath(new URL('../',import.meta.url))
const files=[
 ['client/src/devices.ts',/cloudEndpoint='(https:\/\/[^/']+)\/v1\/sync'/,1],
 ['android/src/CloudTransport.java',/String SITE="(https:\/\/[^/"]+)\/"/,1],
 ['client/src-tauri/src/lib.rs',/const CLOUD_ORIGIN: &str = "(https:\/\/[^/"]+)\/"/,1],
 ['release/web/index.html',/id="cloud-login" class="signIn" href="(https:\/\/[^/"]+)\/"/,3]
]
export function origin(value){
 const url=new URL(value)
 assert(url.protocol==='https:'&&url.origin===value&&!url.port&&
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(url.hostname),
    'Expected an HTTPS origin without path, credentials, query, port or trailing slash')
 return value
}
export function targets(dir=root,next){
 const result=files.map(([name,pattern,n])=>{
   const path=resolve(dir,name),data=readFileSync(path,'utf8')
   const current=origin(data.match(pattern)?.[1])
   assert.equal(data.split(current).length-1,n,'Unexpected endpoint count in '+name)
   return {path,data,current}
 })
 const manifest=resolve(dir,'android/AndroidManifest.xml')
 const xml=readFileSync(manifest,'utf8')
 const current=result[0].current
 const host=new URL(current).hostname
 assert.equal(xml.match(/android:host="([^"]+)"/)?.[1],host,'Android App Link host mismatch')
 assert(result.every(f=>f.current===current),'Cloud endpoint mismatch')
 if(next){
   origin(next)
   writeFileSync(manifest,xml.replace('android:host="'+host+'"','android:host="'+new URL(next).hostname+'"'))
   for(const f of result)writeFileSync(f.path,f.data.replaceAll(current,next))
 }
 return next||current
}
if(import.meta.main){
 const [arg,value]=process.argv.slice(2)
 assert(!arg||arg==='--release'||(arg==='--set'&&value),'Use --set https://your-host or --release')
 const dest=targets(root,arg==='--set'?value:undefined)
 if(arg==='--release')assert(!dest.endsWith('.chatgpt.site'),'The 0.3.x endpoint cannot serve 0.4.0 clients')
 console.log('Cloud origin verified',dest)
}

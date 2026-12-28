import {writeFileSync,readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {config} from './identity.mjs'
import {targets} from './target.mjs'

export function settings(env){
 const {D1_ID,CF_ACCOUNT,FIREBASE_KEY,FIREBASE_PROJECT,FIREBASE_APP}=env
 assert.match(D1_ID||'',/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/,'Missing D1_ID')
 assert.match(CF_ACCOUNT||'',/^[a-f0-9]{32}$/,'Missing CF_ACCOUNT')
 assert(config(env),'Missing Firebase Web config')
 assert.match(FIREBASE_APP,/^1:\d+:web:[a-f0-9]+$/,'Use the Firebase Web app ID')
 return {
   name:'todoflow-cloud',main:'generated/server/worker.js',compatibility_date:'2026-12-01',
   account_id:CF_ACCOUNT,workers_dev:true,preview_urls:false,
   observability:{enabled:false},
   d1_databases:[{binding:'DB',database_name:'todoflow-cloud',database_id:D1_ID,migrations_dir:'drizzle'}],
   triggers:{crons:['17 3 * * *']},
   ratelimits:[{name:'EVENT_LIMITER',namespace_id:'1401',simple:{limit:30,period:60}}],
   vars:{FIREBASE_KEY,FIREBASE_PROJECT,FIREBASE_APP,CF_ACCOUNT,
     DOWNLOAD_ORIGIN:'https://todoflow-next.teal-quail-5634.chatgpt.site'}
 }
}

export async function probe(address,project,request=fetch){
 assert(!address.endsWith('.chatgpt.site'),'Do not point the 0.4.0 build at the old service')
 const get=path=>request(address+path,{redirect:'error',credentials:'omit',signal:AbortSignal.timeout(9000)})
 const r=await get('/v1/config')
 assert.equal(r.status,200)
 const cfg=await r.json()
 assert.equal(cfg.emailAuth,true)
 assert.equal(typeof cfg.mailCode,'boolean')
 assert.deepEqual(Object.keys(cfg).sort(),['emailAuth','firebase','mailCode'])
 const adminCfg=await (await get('/v1/config?admin=1')).json()
 if(project)assert.equal(adminCfg.firebase?.projectId,project)
 for(const path of ['/v1/sync','/v1/devices','/v1/clear'])assert.equal((await get(path)).status,401,path)
 assert.equal((await get('/ops.html')).status,404)
 const home=await get('/')
 assert.match(await home.text(),/id="emailLogin"/)
 assert.match(home.headers.get('cache-control')||'',/no-store/)
}

if(import.meta.main){
 const dir=fileURLToPath(new URL('.',import.meta.url))
 const output=resolve(dir,'wrangler.local.json')
 if(process.argv[2]==='--probe'){
   const cfg=JSON.parse(readFileSync(output))
   await probe(targets(),cfg.vars.FIREBASE_PROJECT)
   console.log('Anonymous access and project checks passed')
 }else{
   const cfg=settings(process.env)
   assert(readFileSync(resolve(dir,cfg.main),'utf8').includes('/v1/config'),'Build cloud first')
   writeFileSync(output,JSON.stringify(cfg,null,2)+'\n',{mode:0o600})
   console.log('Prepared local Worker config. No remote changes.')
 }
}

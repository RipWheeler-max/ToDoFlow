import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,copyFileSync,mkdirSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,dirname} from 'node:path'
import worker from './worker.mjs'
import {settings,probe} from './standalone.mjs'
import {targets,origin} from './target.mjs'

test('一次更新三个客户端和官网的服务地址，并拒绝不安全的地址',t=>{
 const dir=mkdtempSync(join(tmpdir(),'tf-cloud-test-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 for(const path of ['client/src/devices.ts','android/src/CloudTransport.java','android/AndroidManifest.xml','client/src-tauri/src/lib.rs','release/web/index.html']){
   const to=join(dir,path)
   mkdirSync(dirname(to),{recursive:true})
   copyFileSync(new URL('../'+path,import.meta.url),to)
 }
 for(const url of ['http://cloud.example','https://cloud.example/abc','https://name@cloud.example','https://cloud.example?param=1','https://cloud.example#pair','https://127.0.0.1'])assert.throws(()=>origin(url))
 assert.equal(targets(dir),targets())
 targets(dir,'https://cloud.example')
 assert.equal(targets(dir),'https://cloud.example')
})
test('独立部署配置不写入管理员凭据、平台身份信任开关或旧注册开关',async()=>{
 const env={CF_ACCOUNT:'a'.repeat(32),D1_ID:crypto.randomUUID(),FIREBASE_APP:'1:123:web:aa',
   FIREBASE_PROJECT:'fixture-app',FIREBASE_KEY:'test',OWNER_UID:'sensitive',OWNER_EMAIL:'sensitive',CF_ANALYTICS_TOKEN:'sensitive',TRUST_SITES_IDENTITY:'true',LEGACY_EMAIL:'true'}
 assert.throws(()=>settings({}))
 const cfg=settings(env)
 assert.doesNotMatch(JSON.stringify(cfg),/sensitive|TRUST_SITES|LEGACY_EMAIL/)
 assert.equal(cfg.d1_databases[0].binding,'DB')
 const local=url=>worker.fetch(new Request(url),cfg.vars)
 await probe('https://cloud.example','fixture-app',local)
 await assert.rejects(probe('https://cloud.example','wrong-project',local))
 await assert.rejects(probe('https://old.chatgpt.site','fixture-app',local))
})

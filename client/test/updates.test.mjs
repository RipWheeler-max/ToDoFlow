import test from 'node:test'
import assert from 'node:assert/strict'
import {compare,latest,notifyFor} from '../src/updates.ts'
import {emailCredential} from '../src/email.mjs'
import {readFileSync} from 'node:fs'
const data=JSON.parse(readFileSync(new URL('../../release/v0.3.1.json',import.meta.url)))
const prior=JSON.parse(readFileSync(new URL('../../release/v0.3.0.json',import.meta.url)))
const releases=d=>[{draft:false,tag_name:'v'+d.version+'-preview.1',published_at:'2026-12-20',assets:Object.values(d.packages).map(a=>({name:a.file,size:a.size,state:'uploaded'}))}]
for(const platform of ['win','mac','apk']) test(platform+' 官网与 GitHub 能各自独立通知，并选较新版本',()=>{
 const a=latest(data,null,platform),b=latest(null,releases(data),platform)
 assert.equal(a.version,'0.3.1');assert.equal(b.github,true)
 assert.equal(latest(data,releases(data),platform).github,false)
 assert.equal(latest(prior,releases(data),platform).github,true)
 assert.equal(latest(data,releases(prior),platform).github,false)
 assert.equal(notifyFor(a,'0.3.0','',false),true)
 assert.equal(notifyFor(b,'0.3.1','',true),false)
 assert.equal(notifyFor(b,'0.3.2','',false),false)
 assert.equal(notifyFor(a,'0.3.0','0.3.1',false),false)
 assert.equal(notifyFor(a,'0.3.0','0.3.1',true),true)
})
test('缺包、无效清单、草稿与未完成上传不发通知',()=>{
 assert.ok(compare('0.10.0','0.9.8')>0)
 const repo=releases(data)
 repo[0].assets.pop()
 assert.equal(latest(null,repo,'apk'),null)
 repo[0].draft=true
 assert.equal(latest(null,repo,'win'),null)
 repo[0].draft=false;repo[0].assets[0].state='new'
 assert.equal(latest(null,repo,'win'),null)
 assert.equal(latest({version:'9.9.9',packages:{win:{file:'evil.exe'}}},null,'win'),null)
})
test('不接受无效邮箱、短密码，凭据不含原密码',async()=>{
 const pass=crypto.randomUUID()
 await assert.rejects(emailCredential('invalid',pass))
 await assert.rejects(emailCredential('x@example.test','short'))
 const result=await emailCredential('A@Example.test',pass)
 assert.equal(result.email,'a@example.test');assert.ok(!JSON.stringify(result).includes(pass))
 assert.deepEqual(await emailCredential('a@example.test',pass),result)
})
test('云清单接受六位密码，五位或全空格不通过，原有密码可继续登录',async()=>{
 const address='phone@example.test'
 for(const v of ['12345','      ','😀😀😀😀😀','a'.repeat(129)])await assert.rejects(emailCredential(address,v))
 for(const v of ['123456','aB9*ze','longer-password-for-existing-accounts']){
   const cur=await emailCredential(address,v)
   assert.match(cur.proof,/^[0-9a-f]{64}$/)
 }
})

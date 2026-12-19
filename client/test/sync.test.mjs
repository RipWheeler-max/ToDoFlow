import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import {start} from '../../sync/local/server.mjs'
import {fromMac,toMac,changeBody} from '../src/compat/workspace.ts'
const original=JSON.parse(readFileSync(new URL('./fixtures/mac-v2.json',import.meta.url),'utf8'))

async function local(t) {
  const dir=mkdtempSync(join(tmpdir(),'todoflow-test-'))
  let instance
  async function close(){
    if (!instance) return
    const closed=once(instance.server,'close')
    instance.server.close()
    await closed
    instance=null
  }
  t.after(async()=>{await close();rmSync(dir,{recursive:true,force:true})})
  async function reopen(){
    await close()
    instance=await start(dir)
  }
  await reopen()
  async function request(body,token=instance.token) {
    const headers={'content-type':'application/json'}
    if(token) headers.authorization='Bearer '+token
    const response=await fetch(instance.url,{method:body===undefined?'GET':'PUT',headers,body,signal:AbortSignal.timeout(5000)})
    const text=await response.text()
    return {status:response.status,data:text ? JSON.parse(text) : null}
  }
  return {request,reopen}
}

test('本机 HTTP 和 SQLite 重启后保留清单，另一客户端可修改，Mac 端可读回',async t=>{
  const {request,reopen}=await local(t)
  const {items,local:device}=fromMac(original)
  assert.deepEqual(await request(),{status:200,data:{revision:0,items:[]}})
  assert.deepEqual(await request(changeBody(items,0,randomUUID())),{status:200,data:{revision:1}})
  await reopen()
  const peer=(await request()).data
  assert.deepEqual(peer.items,items)
  assert.deepEqual(toMac(peer.items,device),original)
  assert.equal(toMac(peer.items).pins.length,0)
  peer.items.find(t=>t.deleted!==null).deleted=null
  peer.items.find(t=>t.deadline==='2027-01-01').done=true
  assert.equal((await request(changeBody(peer.items,peer.revision,randomUUID()))).data.revision,2)
  const result=toMac((await request()).data.items,device)
  assert.equal(result.tree.items.length,17)
  assert.equal(result.tree.items.find(t=>t.deadline==='2027-01-01').done,true)
  assert.deepEqual(result.pins,original.pins)
  assert.equal(result.deleted,undefined)
})
test('首次写入和后续修改发生竞争时只有一份成功，旧版本不覆盖新数据',async t=>{
  const {request}=await local(t)
  const {items}=fromMac(original)
  for (const base of [0,1]){
    const bodies=['A','B'].map(name=>{
      const copy=structuredClone(items)
      copy[0].title=name+base
      return changeBody(copy,base,randomUUID())
    })
    const results=await Promise.all(bodies.map(body=>request(body)))
    assert.deepEqual(results.map(x=>x.status).sort(),[200,409])
    assert.equal(results.find(r=>r.status===409).data.error,'stale')
    const state=(await request()).data
    assert.equal(state.revision,base+1)
    assert.deepEqual(state.items,JSON.parse(bodies[results.findIndex(x=>x.status===200)]).items)
  }
})
test('丢失响应后原样重试只提交一次，重复操作号不能修改内容',async t=>{
  const {request,reopen}=await local(t)
  const {items}=fromMac(original)
  const op=randomUUID(), body=changeBody(items,0,op)
  await request(body)
  await reopen()
  assert.deepEqual(await request(body),{status:200,data:{revision:1}})
  items[0].title='不能覆盖'
  assert.deepEqual(await request(changeBody(items,0,op)),{status:409,data:{error:'op_reused'}})
  assert.equal((await request()).data.revision,1)
})
test('没有密钥或使用其他密钥时不能读写',async t=>{
  const {request}=await local(t)
  for (const key of [null,'a'.repeat(43)]) {
    assert.equal((await request(undefined,key)).status,401)
    assert.equal((await request(changeBody(fromMac(original).items,0,randomUUID()),key)).status,401)
  }
  assert.equal((await request()).data.revision,0)
})
test('非法字段、丢失节点、循环和损坏输入均不改变数据库',async t=>{
  const {request}=await local(t)
  const {items}=fromMac(original)
  await request(changeBody(items,0,randomUUID()))
  const baseline=await request()
  assert.equal((await request('{')).status,400)
  assert.equal((await request('x'.repeat(1048577))).status,413)
  for (const change of [
    a=>a.pop(),a=>a[0].parent=a[0].id,a=>a[0].pins=[],a=>a[0].deadline='2027-02-29',
    a=>a.push({...a[0]}),a=>a[0].parent=randomUUID(),a=>a[0].done=1,
    a=>a.push({...a[0],id:randomUUID(),parent:a.find(t=>t.deadline==='2028-02-29T00:05').id})
  ]) {
    const bad=structuredClone(items)
    change(bad)
    assert.equal((await request(JSON.stringify({op:randomUUID(),base:1,items:bad}))).status,422)
  }
  assert.deepEqual(await request(),baseline)
})

test('连续一百次写入不因滚动备份中断',async t=>{
  const {request,reopen}=await local(t)
  const {items}=fromMac(original)
  for(let base=0;base<100;base++){
    items[0].note='保存 '+base
    const r=await request(changeBody(items,base,randomUUID()))
    assert.deepEqual(r,{status:200,data:{revision:base+1}})
  }
  await reopen()
  assert.deepEqual((await request()).data.items,items)
})

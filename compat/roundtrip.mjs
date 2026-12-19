// This driver only uses the generated sample files and a fresh loopback server.
import {readFileSync,writeFileSync} from 'node:fs'
import {once} from 'node:events'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {fromMac,toMac,changeBody} from '../client/src/compat/workspace.ts'
import {start} from '../sync/local/server.mjs'
const dir=process.argv[2]
function read(name){return JSON.parse(readFileSync(join(dir,name+'.json'),'utf8'))}
function save(name,content) {
  writeFileSync(join(dir,name+'.json'),JSON.stringify(content),{mode:0o600,flag:'wx'})
}
const v1=fromMac(read('mac-v1'))
save('legacy',toMac(v1.items,v1.local))
const a=fromMac(read('mac-v2'))
async function session(run) {
  const instance=await start(join(dir,'dev'))
  try {
    await run(async (body)=>{
      const response=await fetch(instance.url,{
        method:body===undefined?'GET':'PUT',body,redirect:'error',signal:AbortSignal.timeout(5000),
        headers:{'content-type':'application/json',authorization:'Bearer '+instance.token},
      })
      assert.equal(response.status,200)
      return response.json()
    })
  } finally {
    const closed=once(instance.server,'close')
    instance.server.close()
    await closed
  }
}
await session(async request=>{
  const receipt=await request(changeBody(a.items,0,randomUUID()))
  assert.equal(receipt.revision,1)
})
await session(async request=>{
  const b=await request()
  assert.deepEqual(b.items,a.items)
  save('roundtrip',toMac(b.items,a.local))
  save('peer',toMac(b.items))
  b.items.find(t=>t.deleted!==null).deleted=null
  b.items.find(t=>t.deadline==='2027-01-01').done=true
  b.items.find(t=>t.deadline==='2028-02-29T00:05').note='另一端修改 📷'
  const receipt=await request(changeBody(b.items,b.revision,randomUUID()))
  assert.equal(receipt.revision,2)
})
await session(async request=>{
  const saved=await request()
  assert.equal(saved.revision,2)
  save('changed',toMac(saved.items,a.local))
})

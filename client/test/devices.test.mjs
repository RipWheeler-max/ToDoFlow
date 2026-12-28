import test from 'node:test'
import assert from 'node:assert/strict'
import {deviceScope,refreshDelay,receive,androidRequest,cloudEndpoint} from '../src/devices.ts'
const key='tfd_'+'a'.repeat(64)
test('设备空间隔离并拒绝无效账号标识',()=>{
 assert.notEqual(deviceScope('a'.repeat(64)),deviceScope('b'.repeat(64)))
 for(const v of [key,'',null,undefined,'a'.repeat(63)])assert.throws(()=>deviceScope(v))
})
test('云端轮询在一分钟和五分钟后降频',()=>{
 assert.deepEqual([0,59999,60000,299999,300000,900000].map(refreshDelay),[10000,10000,30000,30000,180000,180000])
})
test('手机只接受固定服务和正确格式的授权',()=>{
 const bridge={sync:()=>assert.fail()}
 assert.throws(()=>androidRequest(bridge,'https://example.invalid/v1/sync',key,null,-1),/有效/)
 assert.throws(()=>androidRequest(bridge,cloudEndpoint,'bad',null,-1),/有效/)
})
test('安卓异步读写按请求分发，保留中文和状态码，异常响应不能当成成功',async()=>{
 const calls=[]
 const bridge={sync:(...params)=>calls.push(params)}
 const ask=body=>androidRequest(bridge,cloudEndpoint,key,body,body?-1:4)
 const a=ask(),b=ask('{}')
 assert.deepEqual(calls[0].slice(1),[key,null,4])
 assert.deepEqual(calls[1].slice(1),[key,'{}',-1])
 receive(calls[1][0],409,'')
 receive(calls[0][0],200,Buffer.from('{"title":"手机📱"}').toString('base64'))
 assert.equal((await a).data.title,'手机📱')
 assert.equal((await b).status,409)
 const bad=ask();receive(calls[2][0],200,'bad');await assert.rejects(bad,/格式/)
 const fail=ask();receive(calls[3][0],0,'');await assert.rejects(fail,/网络/)
})
test('非 200 响应携带 JSON 错误码时正确透传给前端',async()=>{
 const calls=[]
 const p=new Promise((resolve,reject)=>{
  const bridge={sync:()=>{},service:(id)=>calls.push(id)}
  void bridge
 })
 void p
 const {bridgeRequest}=await import('../src/devices.ts')
 let id=''
 const req=bridgeRequest(reqId=>{id=reqId})
 receive(id,409,Buffer.from('{"error":"email_exists"}').toString('base64'))
 assert.deepEqual(await req,{status:409,data:{error:'email_exists'}})
})

import {registerHooks} from 'node:module'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {make} from '../src/model.ts'
import {receive,cloudEndpoint} from '../src/devices.ts'

test('安卓设备首次登录合并，退出重连、换账号、清空及仅连接模式不重复上传',async t=>{
 const settings=new Map(),spaces=new Map()
 const original=make('手机上的清单')
 const device={revision:1,items:[original]}
 const offline={
   offlineRead:async()=>structuredClone(device),offlineSave:async()=>assert.fail(),
   offlineSetting:async(key,v)=>{
     if(v!==undefined&&(key!=='first-sync-owner'||!settings.has(key)))settings.set(key,JSON.stringify(v))
     return settings.get(key)??null
   }
 }
 let current='',uploads=0
 const bridge={useKey:k=>{current=k},currentKey:()=>current,sync(id,key,body){
   const space=spaces.get(key)
   if(body){
     const {base,items}=JSON.parse(body)
     if(base!==space.revision)return receive(id,409,'')
     uploads++;space.revision++;space.items=items
   }
   receive(id,200,Buffer.from(JSON.stringify(space)).toString('base64'))
 }}
 const loader=registerHooks({resolve(spec,context,next){
   if(spec==='./portable.ts')return {url:'data:text/javascript,export const {offlineRead,offlineSave,offlineSetting}=globalThis.__db',shortCircuit:true}
   return next(spec,context)
 }})
 t.after(()=>{loader.deregister();delete globalThis.__db;delete globalThis.window;delete globalThis.document;delete globalThis.location})
 globalThis.__db=offline
 globalThis.window={ToDoFlowAndroid:bridge}
 globalThis.document={documentElement:{hasAttribute:()=>true}}
 globalThis.location=new URL('https://android.invalid/')
 const io=await import('../src/io.ts')
 const first='tfd_'+'1'.repeat(64),second='tfd_'+'2'.repeat(64)
 spaces.set(first,{revision:1,items:[make('云端项目')],workspace:'a'.repeat(64)})
 spaces.set(second,{revision:0,items:[],workspace:'b'.repeat(64)})
 const login=async key=>{
   await io.connectMerged(key,()=>assert.fail(),()=>true)
   assert.equal(current,key)
   await io.session(['',''])
 }
 await login(first)
 assert.deepEqual(spaces.get(first).items.map(i=>i.title),['云端项目','手机上的清单'])
 device.items.push(make('退出后新建'))
 device.revision++
 await login(first);await login(second)
 assert.equal(uploads,1)
 assert.deepEqual(spaces.get(second).items,[])
 assert.equal(device.items.length,2)
 settings.clear()
 spaces.get(first).items=[]
 await login(first);await login(second)
 assert.equal(uploads,1)
 settings.clear()
 await io.connect([cloudEndpoint,second])
 await io.session(['',''])
 await login(second)
 assert.equal(uploads,1)
 settings.clear()
 spaces.get(first).items=[{...original,note:'冲突'}]
 await assert.rejects(io.connectMerged(first,async()=>'cancel',()=>true),/取消/)
 assert.equal(current,'')
 assert.equal(uploads,1)
 assert.equal(spaces.get(first).items[0].note,'冲突')
})

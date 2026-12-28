// In-process integration test. Exercise the actual hook, web transport, local draft
// serialization and sync handler without a network listener or a live account.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {setImmediate as settle} from 'node:timers/promises'
import {syncWorkspace} from '../../sync/worker/index.js'
import {make} from '../src/model.ts'

test('云清单断网连续修改、补传、并发冲突选择和放弃草稿',async t=>{
 const slots=[],effects=[],cleanups=[],timers=new Map()
 let index=0,serial=0
 const hooks={
   useState(value){const i=index++;if(!(i in slots))slots[i]=value;return [slots[i],next=>{slots[i]=typeof next==='function'?next(slots[i]):next}]},
   useRef(current){return slots[index++]??={current}},
   useEffect(run,deps){const i=index++;if(!slots[i]||deps.some((v,k)=>v!==slots[i][k])){
     slots[i]=deps;effects.push(()=>{cleanups[i]?.();cleanups[i]=run()})
   }}
 }
 t.after(()=>{for(const f of cleanups)f?.()})
 const replace=(k,value)=>{
   const old=Object.getOwnPropertyDescriptor(globalThis,k)
   Object.defineProperty(globalThis,k,{value,configurable:true,writable:true})
   t.after(()=>{if(old)Object.defineProperty(globalThis,k,old);else delete globalThis[k]})
 }
 const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}}
 const session=storage(),local=storage()
 session.setItem('tf.email.session','tfw_'+'1'.repeat(64));session.setItem('tf.email.space','2'.repeat(64))
 replace('sessionStorage',session);replace('localStorage',local)
 replace('window',Object.assign(new EventTarget(),{setTimeout(fn){timers.set(++serial,fn);return serial}}))
 replace('document',Object.assign(new EventTarget(),{hidden:false,documentElement:{dataset:{community:'true',email:'true'},hasAttribute:()=>false}}))
 replace('location',new URL('https://test.invalid/app'))
 replace('navigator',{platform:'fixture',userAgent:'fixture',onLine:true})
 replace('__hooks',hooks)
 const loader=registerHooks({resolve(spec,context,next){
   if(spec==='react')return {url:'data:text/javascript,export const {useState,useRef,useEffect}=globalThis.__hooks',shortCircuit:true}
   return next(spec,context)
 }})
 t.after(()=>loader.deregister())
 const initial=make('未修改'),second=make('另一个项目',null,{rank:1})
 let row={revision:1,payload:JSON.stringify([initial,second])}
 const store={read:async()=>row,commit:async(base,op,payload)=>{
   assert.equal(base,row.revision)
   row={revision:base+1,last_op:op,payload}
   return {meta:{changes:1}}
 }}
 replace('fetch',async (path,options)=>{
   assert.equal(path,'/v1/sync')
   assert.equal(options.headers['X-ToDoFlow-Space'],'2'.repeat(64))
   return syncWorkspace(new Request('https://test.invalid'+path,options),store)
 })
 const {useWorkspace}=await import('../src/workspace.ts')
 const render=()=>{
   index=0
   const w=useWorkspace()
   for(const job of effects.splice(0))job()
   return w
 }
 const wait=async predicate=>{
   for(let i=0;i<50;i++){await settle();const w=render();if(predicate(w))return w}
   throw Error('Unexpected workspace state: '+render().error)
 }
 render()
 await wait(w=>w.ready)
 async function edit(title){
   assert.ok(await render().apply({kind:'edit',id:initial.id,patch:{title}}))
   assert.equal(render().snap.items[0].title,title)
 }
 navigator.onLine=false
 await edit('离线编辑一')
 await edit('离线编辑二')
 assert.equal(row.revision,1)
 assert.ok(render().draft.queued)
 assert.equal(JSON.parse(local.getItem('tf:cloud-'+'2'.repeat(64)+'-draft-main')).items[0].title,'离线编辑二')
 navigator.onLine=true
 window.dispatchEvent(new Event('online'))
 await wait(w=>!w.draft&&!w.busy)
 assert.equal(row.revision,2)
 assert.equal(JSON.parse(row.payload)[0].title,'离线编辑二')
 const remoteEdit=title=>{
   const items=JSON.parse(row.payload)
   items[0].title=title
   row={revision:row.revision+1,payload:JSON.stringify(items)}
 }
 navigator.onLine=false
 await edit('保留本机')
 remoteEdit('另一个设备')
 navigator.onLine=true
 window.dispatchEvent(new Event('online'))
 const conflict=await wait(w=>w.draft&&!w.draft.queued&&!w.busy)
 assert.equal(await conflict.resolveDraft(async()=>'cancel'),false)
 assert.equal(JSON.parse(row.payload)[0].title,'另一个设备')
 assert.ok(await render().resolveDraft(async pair=>{assert.equal(pair.cloud.title,'另一个设备');return 'local'}))
 assert.equal(JSON.parse(row.payload)[0].title,'保留本机')
 navigator.onLine=false
 await edit('放弃这次修改')
 navigator.onLine=true
 assert.ok(await render().clearDraft())
 assert.equal(render().snap.items[0].title,'保留本机')
 assert.equal(render().draft,null)
})

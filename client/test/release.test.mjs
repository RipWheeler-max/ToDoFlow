import test from 'node:test'
import assert from 'node:assert/strict'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {combine} from '../src/merge.ts'
import {make,change} from '../src/model.ts'
import {fromMac,changeBody,root} from '../src/compat/workspace.ts'
import {decodeAppearance,withAppearance,defaults} from '../src/appearance.ts'
import {google} from '../agent/connect.mjs'

const fixture=JSON.parse(readFileSync(new URL('./fixtures/mac-v2.json',import.meta.url)))
test('Mac 的列宽、高度、背景与独立小窗进入 Next，导出后外观一致',()=>{
 const a=fromMac(fixture),view=decodeAppearance(a)
 assert.equal(view.prefs.theme,3);assert.equal(view.prefs.top,true)
 assert.equal(view.prefs.widths.root,222)
 assert.equal(view.prefs.heights[fixture.pins[1].id.toLowerCase()],156)
 assert.equal(view.windows.size,2)
 assert.equal(view.windows.get(fixture.pins[0].id.toLowerCase()).opacity,.68)
 const p={...view.prefs,limit:5,opacity:.26,dark:true,tab:2,selected:null,image:'AQID',hideProgress:{[a.items[0].id]:true}}
 view.windows.set('root',{...defaults,top:true,seen:true,theme:1})
 a.local.preferences.token='do-not-export'
 const out=withAppearance(a.items,a.local,p,view.windows)
 assert.equal(out.selected,root)
 assert.equal('token' in out,false)
 assert.deepEqual(out.nextHideProgress,[a.items[0].id.toUpperCase()])
 const b=fromMac(out)
 assert.deepEqual(decodeAppearance(b),{prefs:p,windows:view.windows})
 const wire=changeBody(b.items,1,crypto.randomUUID())
 assert.ok(!wire.includes('AQID')&&!wire.includes('opacity')&&!wire.includes('do-not-export')&&!wire.includes('hideProgress'))
})
test('异常的外观参数不会生成额外窗口或无效选中项',()=>{
 const m=fromMac(fixture)
 Object.assign(m.local.preferences,{columnLimit:100,pins:[{id:crypto.randomUUID()},null,{id:'root'}],selected:'not-a-uuid',backdrop:{image:'url(bad)'}})
 const {prefs,windows}=decodeAppearance(m)
 assert.equal(prefs.selected,null);assert.equal(prefs.limit,6);assert.equal(prefs.image,'');assert.equal(windows.size,0)
})
test('并发编辑不同事项以及各自新增保留双方修改，重试不重复追加',()=>{
 const a=make('甲'),b=make('乙',null,{rank:1}),base=[a,b]
 const left=change([{...a,done:true},b],{kind:'create',rows:[make('丙')]})
 const right=change([a,{...b,note:'内容'}],{kind:'create',rows:[make('丁')]})
 const next=combine(base,left,right)
 assert.deepEqual(next.map(t=>t.title),['甲','乙','丁','丙'])
 assert.equal(next[0].done,true);assert.equal(next[1].note,'内容')
 assert.deepEqual(next.map(t=>t.rank),[0,1,2,3])
 assert.equal(combine(right,next,next),next)
 assert.equal(base[0].done,false)
})
test('同一项冲突、层级联动、删除、排序均阻止自动覆盖',()=>{
 const a=make('甲'),b=make('乙',a.id,{rank:1}),base=[a,b]
 const left=[a,{...b,title:'丙'}]
 for(const other of [[a,{...b,title:'丁'}],[{...a,done:true},b],[{...a,deleted:1},b],[a],[{...a,rank:1},{...b,rank:0}]]){
    assert.equal(combine(base,left,other),null)
    assert.equal(combine(base,other,left),null)
 }
})
test('临时目录中注册与断开 Agent 保留已有设置，遇到同名冲突不覆盖',t=>{
 const dir=mkdtempSync(join(tmpdir(),'tf-settings-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 const file=join(dir,'.gemini/config/mcp_config.json')
 const entry={command:'node',args:['example.mjs']}
 google(dir,entry,true)
 const json=JSON.parse(readFileSync(file,'utf8'))
 json.mcpServers.existing={command:'example',args:[]};json.keep=true
 writeFileSync(file,JSON.stringify(json))
 assert.throws(()=>google(dir,{...entry,command:'other'},false))
 assert.deepEqual(JSON.parse(readFileSync(file,'utf8')),json)
 google(dir,entry,true);google(dir,entry,false)
 assert.deepEqual(JSON.parse(readFileSync(file,'utf8')),{keep:true,mcpServers:{existing:json.mcpServers.existing}})
})

import {once} from 'node:events'
import {registry} from '../../sync/local/devices.mjs'
import {host} from '../../sync/local/host.mjs'
import {randomUUID} from 'node:crypto'
test('四个独立设备凭据读写同一服务，按版本读取并单独撤销其中一台',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'tf-service-'))
 assert.throws(()=>host(dir,0,false,{bind:'0.0.0.0'}),/HTTPS/)
 assert.throws(()=>host(dir,0,true,{bind:'0.0.0.0'}),/仅限本机/)
 assert.throws(()=>host(dir,0,false,{cert:'cert'}),/同时提供/)
 const server=host(dir,0)
 await once(server,'listening')
 const admin=registry(dir)
 t.after(async()=>{admin.close();server.close();await once(server,'close');rmSync(dir,{recursive:true,force:true})})
 const url='http://127.0.0.1:'+server.address().port+'/v1/sync'
 const clients=['Mac','Windows','iPhone','Android'].map(n=>admin.add(n))
 assert.equal(new Set(clients.map(c=>c.token)).size,4)
 assert.equal(admin.list().length,4)
 assert.ok(admin.list().every(c=>!c.token&&!c.digest))
 const call=async(i,body,known=-1)=>{
   const headers={authorization:'Bearer '+clients[i].token,'content-type':'application/json','x-todoflow-revision':String(known)}
   const res=await fetch(url,{headers,method:body?'PUT':'GET',body})
   return [res.status,await res.json()]
 }
 for(let i=0;i<4;i++){
   const [status,s]=await call(i)
   assert.equal(status,200);assert.equal(s.revision,i);assert.equal(s.items.length,i)
   s.items.push(make(clients[i].label,null,{rank:i}))
   assert.deepEqual(await call(i,changeBody(s.items,i,randomUUID())),[200,{revision:i+1}])
 }
 for(let i=0;i<4;i++){
   assert.deepEqual((await call(i))[1].items.map(t=>t.title),clients.map(c=>c.label))
   assert.deepEqual(await call(i,undefined,4),[200,{revision:4}])
 }
 assert.equal(admin.revoke(clients[2].id),true)
 assert.equal((await call(2,undefined,4))[0],401)
 assert.equal((await call(2,changeBody([],4,randomUUID())))[0],401)
 assert.equal((await call(1))[0],200)
})

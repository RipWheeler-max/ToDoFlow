import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {readFileSync,rmSync,mkdtempSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {once} from 'node:events'
import {host} from '../../sync/local/host.mjs'
import {sample,tree,change,make,outline} from '../src/model.ts'
import {execute} from '../src-tauri/agent/stdio.mjs'
import {toMac,fromMac} from '../src/compat/workspace.ts'

test('整支完成与单独完成，重新打开仅影响祖先',()=>{
 const a=sample(),id=a[0].id
 const only=change(a,{kind:'toggle',id})
 assert.ok(only[0].done&&!only[1].done)
 const all=change(a,{kind:'toggle',id,all:true})
 assert.ok(tree(all).below(id).every(n=>n.done))
 const leaf=all.find(n=>n.title==='清洁滤镜')
 const again=change(all,{kind:'toggle',id:leaf.id})
 assert.ok(tree(again).path(leaf.id).every(n=>!n.done))
 assert.equal(again.find(n=>n.title==='装好三脚架').done,true)
 assert.ok(!a[0].done)
})
test('暂停、移动、整支删除与恢复',()=>{
 const a=sample(),id=a[0].id
 const paused=change(a,{kind:'pause',id})
 assert.equal(paused[0].paused,true)
 assert.throws(()=>change(a,{kind:'move',id,into:a[1].id}))
 const moved=change(paused,{kind:'move',id,into:a.at(-1).id})
 assert.equal(tree(moved).index.get(id).paused,false)
 const deleted=change(moved,{kind:'remove',id})
 assert.equal(tree(deleted).active(a[1].id),false)
 const back=change(deleted,{kind:'restore',id})
 assert.deepEqual(back,moved)
})
test('同组拖动不影响下级、其他组和备注',()=>{
 const a=sample(),[b,c,d]=tree(a).children(a[0].id)
 const moved=change(a,{kind:'reorder',id:b.id,anchor:d.id,after:true})
 assert.deepEqual(tree(moved).children(a[0].id).slice(0,3).map(t=>t.id),[c,d,b].map(t=>t.id))
 assert.deepEqual(tree(moved).below(b.id),tree(a).below(b.id))
 assert.throws(()=>change(a,{kind:'reorder',id:b.id,anchor:a[0].id,after:true}))
})
test('AI 支持十层与多级编号，拒绝跳级、超深、空标题',()=>{
 const text=Array.from({length:10},(_,i)=>'  '.repeat(i)+'- 第'+i+'层').join('\n')
 const draft=outline(text,null,0)
 assert.equal(tree(change([],{kind:'create',rows:draft})).path(draft.at(-1).id).length,10)
 assert.throws(()=>outline(text,null,1))
 assert.throws(()=>outline('1.1 未提供上级',null,0))
 const rows=outline('1. 准备\n1.1 [x] 检查｜写下数量\n1.2 复核',null,0)
 assert.equal(rows[1].parent,rows[0].id)
 assert.equal(rows[1].note,'写下数量');assert.equal(rows[1].done,true)
 assert.throws(()=>change([],{kind:'create',rows:[make('   ')]}))
})
test('备份重新加载，设备图标与回收站分离',()=>{
 const a=sample()
 const b=change(a,{kind:'remove',id:a[1].id})
 const result=fromMac(toMac(b))
 assert.equal(tree(result.items).trash.length,1)
 assert.deepEqual(tree(result.items).below(a[0].id).map(t=>t.title),tree(b).below(a[0].id).map(t=>t.title))
})
test('Agent 开关、批量新增去重、查询、编辑、软删除、stdio 工具发现',t=>{
 const dir=mkdtempSync(join(tmpdir(),'tf-mcp-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 const path=join(dir,'dev.sqlite'),db=new DatabaseSync(path)
 db.exec(readFileSync(new URL('../../sync/drizzle/0000_workspace.sql',import.meta.url),'utf8'))
 db.exec("CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT);INSERT INTO workspace VALUES(1,1,'start','[]',1)")
 assert.throws(()=>execute(path,'todo_list',{}),/开启/)
 db.exec("INSERT INTO settings VALUES('agent-enabled','true')");db.close()
 const create={request_id:'one',items:[{title:'准备'},{title:'检查',level:2},{title:'拍照',level:3,note:'登记'}]}
 const a=execute(path,'todo_create',create)
 assert.equal(execute(path,'todo_create',create).replayed,true)
 assert.throws(()=>execute(path,'todo_create',{...create,items:[{title:'不同内容'}]}))
 assert.throws(()=>execute(path,'todo_create',{...create,request_id:'two',items:[{title:'无上级',level:2}]}))
 assert.equal(execute(path,'todo_list',{query:'拍照'}).items[0].note,undefined)
 execute(path,'todo_update',{id:a.ids[2],done:true,deadline:'2028-02-29'})
 assert.equal(execute(path,'todo_list',{parent_id:a.ids[1]}).items[0].done,true)
 assert.equal(execute(path,'todo_delete',{id:a.ids[0]}).count,3)
 assert.equal(execute(path,'todo_list',{}).total,0)
 const proc=spawnSync(process.execPath,[fileURLToPath(new URL('../src-tauri/agent/stdio.mjs',import.meta.url)),'--db',path],{input:'{"jsonrpc":"2.0","id":1,"method":"tools/list"}\n',encoding:'utf8'})
 assert.equal(JSON.parse(proc.stdout).result.tools.length,4)
})
test('预览只允许同源访问，正常服务必须鉴权',async t=>{
 for (const preview of [true,false]){
  const dir=mkdtempSync(join(tmpdir(),'tf-service-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const server=host(dir,0,preview)
  await once(server,'listening')
  try{
   const url='http://127.0.0.1:'+server.address().port+'/v1/sync'
   assert.equal((await fetch(url)).status,401)
   assert.equal((await fetch(url,{headers:{'x-todoflow':'local'}})).status,preview?200:401)
   assert.equal((await fetch(url,{headers:{'x-todoflow':'local',origin:'https://example.invalid'}})).status,preview?403:401)
   assert.equal((await fetch(url,{headers:{authorization:'Bearer '+readFileSync(join(dir,'device.key'),'utf8')}})).status,200)
  }finally{server.close();await once(server,'close')}
 }
})

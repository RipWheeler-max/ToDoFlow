import {test} from 'node:test'
import assert from 'node:assert/strict'
import {change,make,TODO_ID,isTodoBox,tree,today} from '../src/model.ts'
import {outlineRows,todoItems,dueItems} from '../src/androidLists.ts'
import {checkItems,changeBody} from '../src/compat/workspace.ts'
import {mergeFirst} from '../src/firstSync.ts'

test('Todo 容器自动创建、与项目隔离、支持同步校验和完成切换',()=>{
 const first=make('买牛奶',TODO_ID,{deadline:today()})
 const second=make('回电话',TODO_ID)
 let items=change([],{kind:'create',rows:[first,second]})
 const box=items.find(isTodoBox)
 assert.ok(box)
 assert.equal(box.id,TODO_ID)
 assert.equal(box.title,'Todo')
 // Passes wire-format validation and JSON payload serializer
 checkItems(items)
 changeBody(items,0,crypto.randomUUID())

 const project=make('搬家计划')
 items=change(items,{kind:'create',rows:[project]})
 items=change(items,{kind:'toggle',id:first.id})
 const t=tree(items)

 // Projects list never shows the reserved Todo box
 const rootProjects=outlineRows(t,null,0,false,new Set())
 assert.deepEqual(rootProjects.map(r=>r.item.id),[project.id])

 // Todo list cleanly splits open vs completed items
 assert.deepEqual(todoItems(t,false).map(n=>n.id),[second.id])
 assert.deepEqual(todoItems(t,true).map(n=>n.id),[first.id])

 // Reopen first Todo so it shows in Today agenda alongside due project tasks
 items=change(items,{kind:'toggle',id:first.id})
 const due=dueItems(tree(items),new Date())
 assert.ok(due.some(n=>n.id===first.id))
 assert.equal(tree(items).path(first.id)[0].title,'Todo')
})

test('Todo 容器受保护，Todo 与项目可双向转换',()=>{
 const todo=make('整理照片',TODO_ID)
 let items=change([],{kind:'create',rows:[todo]})
 for(const bad of [
   {kind:'remove',id:TODO_ID},
   {kind:'pause',id:TODO_ID},
   {kind:'toggle',id:TODO_ID},
   {kind:'move',id:TODO_ID,into:null},
   {kind:'edit',id:TODO_ID,patch:{title:'改名'}}
 ]){
   assert.throws(()=>change(items,bad))
 }
 // Promote Todo to top-level project
 items=change(items,{kind:'move',id:todo.id,into:null})
 assert.equal(items.find(n=>n.id===todo.id).parent,null)
 // Move back into Todo
 items=change(items,{kind:'move',id:todo.id,into:TODO_ID})
 assert.equal(items.find(n=>n.id===todo.id).parent,TODO_ID)
})

test('两台离线设备各自创建首个 Todo 后首次合并无冲突',async()=>{
 const a=change([],{kind:'create',rows:[make('拿快递',TODO_ID)]})
 const b=change([],{kind:'create',rows:[make('缴水费',TODO_ID)]})
 let conflicts=0
 const res=await mergeFirst(a,b,async()=>{conflicts++;return 'cancel'})
 assert.equal(conflicts,0)
 assert.equal(res.changed,true)
 const t=tree(res.items)
 assert.equal(res.items.filter(isTodoBox).length,1)
 assert.equal(todoItems(t,false).length,2)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {make,tree,change,groups,deadline} from '../src/model.ts'
import {outlineRows,dueItems,findItems,expandPath} from '../src/androidLists.ts'
const view=(rows,parent=null,hide=false,fold=new Set(),group=0)=>outlineRows(tree(rows),parent,group,hide,fold)
test('安卓项目页只列项目，项目内展开到第十层，折叠与定位不会修改原始清单',()=>{
 const rows=[]
 for(let d=1;d<=10;d++)rows.push(make('层'+d,rows.at(-1)?.id??null,{rank:d-1}))
 const copy=structuredClone(rows),root=rows[0].id
 assert.equal(view(rows).length,1)
 assert.deepEqual(view(rows,root).map(r=>r.depth),[0,1,2,3,4,5,6,7,8])
 const hidden=new Set([rows[1].id,rows[4].id])
 assert.equal(view(rows,root,false,hidden).length,1)
 assert.equal(view(rows,root,false,expandPath(tree(rows),rows[9].id,hidden)).length,9)
 assert.equal(hidden.size,2)
 assert.deepEqual(rows,copy)
})
test('安卓分组、完成进度和同级排序遵循桌面数据，已删除分支不出现在搜索里',()=>{
 const a=make('项目',null),b=make('任务',a.id,{note:'会议记录'}),c=make('分支',a.id),d=make('完成',b.id,{done:true}),e=make('暂停',null,{paused:true})
 const items=change([],{kind:'create',rows:[a,b,c,d,e]})
 assert.equal(view(items,null,false,new Set(),groups.indexOf('已暂停'))[0].item.id,e.id)
 assert.equal(view(items,a.id,true)[0].completed,1)
 assert.equal(view(items,a.id,true).length,2)
 const next=change(items,{kind:'reorder',id:c.id,anchor:b.id,after:false})
 assert.deepEqual(view(next,a.id).map(r=>r.item.id),[c.id,b.id,d.id])
 assert.equal(findItems(tree(items),' 记录 ')[0].id,b.id)
 const removed=change(next,{kind:'remove',id:b.id})
 assert.deepEqual(findItems(tree(removed),'完成'),[])
 assert.equal(view(change(removed,{kind:'restore',id:b.id}),a.id).length,3)
})
test('今天按本机日历列出逾期与今天待办，跳过暂停、完成和删除分支',()=>{
 const now=new Date(2026,11,20,10),a=make('项目',null),b=make('暂停',null,{paused:true}),c=make('已删除',null,{deleted:1})
 const due=(parent,deadline,done=false)=>make(deadline,parent.id,{deadline,done})
 const rows=[a,b,c,due(a,'2026-12-20T15:30'),due(a,'2026-12-19'),due(a,'2026-12-20',true),due(a,'2026-12-21'),due(b,'2026-12-20'),due(c,'2026-12-19')]
 assert.deepEqual(dueItems(tree(rows),now).map(n=>n.deadline),['2026-12-19','2026-12-20T15:30'])
})
test('今天内已经到点的任务标为逾期，全天任务到次日才逾期',()=>{
 const now=new Date(2026,11,20,10,10)
 assert.equal(deadline('2026-12-20T10:09',now).late,true)
 assert.equal(deadline('2026-12-20T10:10',now).late,false)
 assert.equal(deadline('2026-12-20',now).late,false)
 assert.equal(deadline('2026-12-20',new Date(2026,11,21)).late,true)
})

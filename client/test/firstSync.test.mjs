import test from 'node:test'
import assert from 'node:assert/strict'
import {make,change} from '../src/model.ts'
import {combine} from '../src/merge.ts'
import {mergeFirst,firstPolicy} from '../src/firstSync.ts'
import {payload,extend,temporary,reviewDraft} from '../src/pending.ts'
const skip=()=>assert.fail('不应出现冲突')
test('首次自动合并保留同名不同编号及子层级，保留删除状态，纯排序以云端为准',async()=>{
 const x=make('重名'),y=make('重名'),child=make('子项',y.id,{deleted:125})
 const cloud=[x],local=[{...x,rank:8},y,child]
 const out=await mergeFirst(local,cloud,skip)
 assert.deepEqual(out,{changed:true,items:[x,{...y,rank:1},{...child,rank:2}]})
 assert.deepEqual(await mergeFirst(local,out.items,skip),{...out,changed:false})
 assert.equal(cloud.length,1)
})
test('云端排序优先，本机新增项按原先顺序追加，原件不变',async()=>{
 const x=make('甲'),y=make('乙',null,{rank:1}),a=make('丙'),b=make('丁',a.id,{rank:1})
 const cloud=[y,x],local=[b,{...y,note:'补充',rank:9},a]
 const before=structuredClone({cloud,local})
 const result=await mergeFirst(local,cloud,async()=>'local')
 assert.deepEqual(result.items,[x,{...y,note:'补充'},{...a,rank:2},{...b,rank:3}])
 assert.deepEqual({cloud,local},before)
 assert.equal((await mergeFirst(local,result.items,skip)).changed,false)
})
test('旧清单同序号仅重新编号时合并独立修改，真实排序或同一项冲突仍需选择',()=>{
 const a=make('甲'),b=make('乙',null,{rank:1}),c=make('丙')
 const base=[a,b,c],before=structuredClone(base)
 const mine=change(base,{kind:'toggle',id:c.id})
 const theirs=change(base,{kind:'edit',id:a.id,patch:{note:'新备注'}})
 const merged=combine(base,mine,theirs)
 assert.deepEqual(merged,[{...a,note:'新备注'},{...c,rank:1,done:true},{...b,rank:2}])
 assert.equal(combine(base,mine,mine),mine)
 assert.equal(combine(base,mine,change(base,{kind:'edit',id:c.id,patch:{title:'丙改名'}})),null)
 assert.equal(combine(base,mine,change(base,{kind:'reorder',id:a.id,anchor:c.id,after:true})),null)
 assert.equal(combine(base,mine,change(base,{kind:'move',id:b.id,into:a.id})),null)
 assert.equal(combine(base,mine,change(base,{kind:'remove',id:b.id})),null)
 assert.deepEqual(base,before)
})
test('逐项解决冲突，取消不会改写原件，拒绝合并形成环的移动',async()=>{
 const x=make('原始'),local={...x,note:'修改'},y=make('同事')
 for(const side of ['local','cloud']){
   const result=await mergeFirst([local],[x],async pair=>{assert.equal(pair.local.note,'修改');return side})
   assert.equal(result.changed,side==='local')
   assert.equal(result.items[0].note,side==='local'?'修改':'')
 }
 await assert.rejects(mergeFirst([local],[x],async()=>'cancel'),/取消/)
 assert.equal(x.note,'')
 await assert.rejects(mergeFirst([x,{...y,parent:x.id}],[y,{...x,parent:y.id}],async p=>p.local.id===x.id?'cloud':'local'),/循环/)
})
test('换账号、主动清空和导入完成的空间不再自动上传，首次连接正常导入',()=>{
 assert.equal(firstPolicy('a','b',false,false),'other')
 assert.equal(firstPolicy('a','a',true,false),'skip')
 assert.equal(firstPolicy('','a',false,true),'skip')
 assert.equal(firstPolicy('','a',false,false),'merge')
 assert.equal(firstPolicy('a','a',false,false),'merge')
})
test('补传保留最后已知的云端版本和多次本机操作，只上传改动条目',()=>{
 const x=make('A'),y=make('B'),z=make('C')
 const draft={base:9,ancestor:[x,y],items:[{...x,done:true},y],op:crypto.randomUUID(),queued:true}
 const second=extend(draft,[...draft.items,z])
 const third=extend(second,[second.items[0],y,{...z,title:'修订'}])
 assert.notEqual(second.op,third.op)
 assert.equal(third.base,9)
 assert.deepEqual(third.ancestor,[x,y])
 const delta=JSON.parse(payload(third.items,third.base,third.op,third.ancestor))
 assert.deepEqual(delta.changes,[third.items[0],third.items[2]])
 assert.deepEqual(JSON.parse(payload([x],9,third.op,[x,y])).items,[x])
 assert.throws(()=>extend({...draft,queued:false},[x,y]))
 const review=reviewDraft(third,[x,{...y,done:true}])
 assert.deepEqual(review.changes,delta.changes)
 assert.equal(review.cloud.get(y.id).done,true)
 assert.throws(()=>reviewDraft(third,[]),/云清单为空/)
 assert.throws(()=>reviewDraft(third,[x]),/重建/)
})
test('只有临时网络或服务故障进入补传，冲突、账号异常及格式错误均等待处理',()=>{
 for(const msg of ['无法连接云清单，请检查网络','无法连接同步服务','连接超时','同步超时','无法同步，服务状态 503','无法同步，服务状态 429'])assert.ok(temporary(Error(msg)))
 for(const msg of ['stale','已退出','无法同步，服务状态 403','同步内容超过 1 MiB','同步服务拒绝了本次修改'])assert.ok(!temporary(Error(msg)))
})

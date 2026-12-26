import test from 'node:test'
import assert from 'node:assert/strict'
import {make,tree,change} from '../src/model.ts'
import {dueItems,agendaGroups} from '../src/androidLists.ts'
import {focusRefresh,backgroundDelay} from '../src/windowRefresh.ts'
import {newAttempt,challengeOf,pairWatcher} from '../src/pairing.ts'

test('今天按本地日期和分钟分组，跨日更新且勾选后立即移除',()=>{
 const project=make('项目'),sub=make('子项',project.id)
 const task=(title,date,parent=sub.id)=>make(title,parent,{deadline:date})
 const old=task('昨天','2026-12-25')
 const morning=task('上午','2026-12-26T09:00')
 const day=task('全天','2026-12-26',null)
 const next=task('明天','2026-12-27')
 const rows=[project,sub,old,morning,day,next]
 const view=(list,now)=>agendaGroups(dueItems(tree(list),now),now).map(g=>g.items.map(n=>n.title))
 assert.deepEqual(view(rows,new Date(2026,11,26,9,0)),[['昨天'],['全天','上午']])
 assert.deepEqual(view(rows,new Date(2026,11,26,9,1)),[['昨天','上午'],['全天']])
 const changed=change(rows,{kind:'toggle',id:morning.id})
 assert.deepEqual(view(changed,new Date(2026,11,27,0,0)),[['昨天','全天'],['明天']])
 assert.equal(tree(changed).path(old.id).length,3)
})
test('两次登录使用不同的一次性授权请求，三端的凭证都只留在应用内',async()=>{
 const a=newAttempt(),b=newAttempt()
 const challenge=await challengeOf(a)
 assert.match(challenge,/^[a-f0-9]{64}$/)
 assert.notEqual(a.secret,challenge)
 assert.notEqual(challenge,await challengeOf(b))
 assert.equal(challenge,await challengeOf(a))
})
test('浏览器授权返回的多次焦点事件只兑换一次，关闭后不再请求',async t=>{
 t.mock.timers.enable({apis:['setTimeout']})
 let calls=0,ready=false,release
 const pending=new Promise(r=>{release=r})
 const watch=pairWatcher(async()=>{calls++;await pending;return true},()=>ready)
 t.mock.timers.tick(2300)
 assert.equal(calls,0)
 ready=true
 watch.resume();watch.resume();t.mock.timers.tick(100)
 watch.resume();t.mock.timers.tick(12000)
 assert.equal(calls,1)
 release();await pending;await Promise.resolve()
 watch.stop();watch.resume();t.mock.timers.tick(30000)
 assert.equal(calls,1)
})
test('快速切换窗口合并重复检查，最近读取、隐藏和退出状态不读盘',t=>{
 t.mock.timers.enable({apis:['setTimeout']})
 let calls=0,visible=true,elapsed=5000
 const wake=focusRefresh(async()=>{calls++},()=>visible,()=>elapsed)
 for(let n=0;n<50;n++){wake.resume();t.mock.timers.tick(10)}
 assert.equal(calls,0)
 t.mock.timers.tick(100);assert.equal(calls,1)
 elapsed=25;wake.resume();t.mock.timers.tick(200);assert.equal(calls,1)
 elapsed=5000;wake.resume();visible=false;t.mock.timers.tick(200);assert.equal(calls,1)
 visible=true;wake.resume();wake.stop();t.mock.timers.tick(200);assert.equal(calls,1)
 assert.ok(backgroundDelay(true,false)>backgroundDelay(true,true))
})

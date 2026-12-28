import {test} from 'node:test'
import assert from 'node:assert/strict'
import {item,change} from '../../cloud/test-fixture.mjs'
import {phone} from './phone.mjs'

test('Android 登录只兑换一次，电脑 8 项和手机 3 项合并成 11 项',async t=>{
 const local=Array.from({length:3},(_,i)=>({...item('手机'+i),rank:i}))
 const remote=Array.from({length:8},(_,i)=>({...item('电脑'+i),rank:i}))
 const p=phone(t,local)
 const a=await p.cloud.web('alice')
 assert.equal((await p.cloud.sync(a,change(0,remote))).status,200)
 await p.login('alice')
 assert.equal(p.state.redeems,1)
 assert.equal(p.state.writes,1)
 const expected=[...remote,...local].map((row,rank)=>({...row,rank}))
 assert.deepEqual(Array.from(p.query('.ah-scroll').querySelectorAll('.ah-name'),el=>el.textContent),
   expected.map(row=>row.title))
 assert.deepEqual((await (await p.cloud.sync(a)).json()).items,expected)
 await p.tap('设置')
 await p.wait(()=>p.query('.ah-avatar img'),'Google avatar')
 assert.match(p.current(),/晴天/)
})

const see=async(p,headers)=>(await p.cloud.sync(headers)).json()
const put=async(p,headers,items,base=0)=>assert.equal((await p.cloud.sync(headers,change(base,items))).status,200)
const start=async p=>{
 await p.tap('设置')
 await p.tap('登录或注册 · 云同步Google 或邮箱登录后自动同步')
 await p.wait(()=>p.state.challenge,'challenge')
}
async function logout(p){
 const key=p.state.key
 p.query('.ah-avatar').closest('button').click()
 await p.tap('退出登录')
 await p.wait(()=>!p.state.key&&p.find('新建项目'),'local home')
 assert.equal(p.state.profile,'')
 assert.equal((await p.cloud.sync({authorization:'Bearer '+key})).status,401)
}

test('退出回到本机，重新登录不重复合并，换邮箱账号不显示上一账号的清单或头像',async t=>{
 const local=item('本机原件'),a=item('甲的清单'),b=item('乙的清单')
 const p=phone(t,[local])
 const alice=await p.cloud.web('alice'),bob=await p.cloud.web('bob')
 await put(p,alice,[a]);await put(p,bob,[b])
 p.state.avatar=false
 await p.login('alice')
 await p.tap('设置')
 assert.equal(p.query('.ah-avatar').textContent,'晴')
 assert.equal(p.query('.ah-avatar img'),null)
 await logout(p)
 assert.ok(p.find('打开项目 本机原件'))
 assert.ok(!p.find('打开项目 甲的清单'))
 await p.login('alice')
 assert.equal((await see(p,alice)).revision,2)
 assert.equal(p.state.writes,1)
 await p.tap('设置')
 await logout(p)
 await p.login('bob','password')
 assert.ok(p.find('打开项目 乙的清单'))
 assert.doesNotMatch(p.current(),/甲的清单|本机原件/)
 await p.tap('设置')
 assert.equal(p.query('.ah-avatar').textContent,'B')
 assert.doesNotMatch(p.current(),/晴天/)
 assert.deepEqual(await see(p,bob),{revision:1,items:[b]})
 assert.deepEqual(p.rows.get('current').items,[local])
})

test('手机断网勾选两项，联网一次补传，电脑上的独立修改保留',async t=>{
 const tasks=['采购','复核','发货'].map((name,rank)=>({...item(name),rank}))
 const p=phone(t),a=await p.cloud.web('alice')
 await put(p,a,tasks)
 await p.login('alice')
 p.state.online=false
 await p.tap('完成 采购')
 await p.wait(()=>p.current().includes('已存本机'))
 await p.tap('完成 复核')
 await p.wait(()=>!p.find('完成 复核'))
 assert.equal((await see(p,a)).revision,1)
 const next=[tasks[0],tasks[1],{...tasks[2],title:'电脑端改名'}]
 await put(p,a,next,1)
 p.state.online=true
 p.signal('online')
 await p.wait(()=>!p.query('.banner')&&p.find('打开项目 电脑端改名'),'offline rebase')
 assert.deepEqual(await see(p,a),{revision:3,items:[{...tasks[0],done:true},{...tasks[1],done:true},next[2]]})
})

test('同一事项不同内容，取消合并时两端原件保持不变',async t=>{
 const local=item('手机标题'),remote={...local,title:'电脑标题'}
 const p=phone(t,[local]),a=await p.cloud.web('alice')
 await put(p,a,[remote])
 await start(p)
 await p.authorize('alice')
 await p.wait(()=>p.find('取消合并'),'conflict dialog')
 assert.match(p.current(),/手机标题/)
 assert.match(p.current(),/电脑标题/)
 await p.tap('取消合并')
 await p.wait(()=>p.current().includes('已取消合并'))
 assert.equal(p.state.key,'')
 assert.equal(p.state.profile,'')
 assert.equal(p.state.writes,0)
 assert.deepEqual(p.rows.get('current').items,[local])
 assert.deepEqual(await see(p,a),{revision:1,items:[remote]})
})

test('过期授权不能登录或合并，重新发起可恢复',async t=>{
 const p=phone(t,[item('原件')])
 const a=await p.cloud.web('alice')
 await start(p)
 await p.authorize('alice')
 p.cloud.db.exec('UPDATE device_approvals SET expires_ms=0')
 await p.wait(()=>p.current().includes('登录已失效'),'expired ticket')
 assert.equal(p.state.key,'')
 assert.equal(p.state.ticket,'')
 assert.equal((await see(p,a)).revision,0)
 await p.tap('重新登录')
 await p.authorize('alice')
 await p.wait(()=>p.state.key&&p.find('打开项目 原件'),'retry')
 assert.equal((await see(p,a)).revision,1)
})

test('首次合并后立刻断网，手机与电脑各改一项仍可自动合并',async t=>{
 const p=phone(t,[item('手机任务')]),a=await p.cloud.web('alice')
 await put(p,a,[item('电脑任务'),{...item('另一项'),rank:1}])
 await p.login('alice')
 const before=await see(p,a)
 assert.equal(before.items.length,3)
 p.state.online=false
 await p.tap('完成 手机任务')
 await p.wait(()=>p.current().includes('已存本机'))
 const updated=before.items.slice().sort((x,y)=>x.rank-y.rank)
   .map((row,rank)=>({...row,rank,title:row.title==='电脑任务'?'改名后':row.title}))
 await put(p,a,updated,before.revision)
 p.state.online=true
 p.signal('online')
 await p.wait(()=>!p.current().includes('已存本机'),'finished retry')
 assert.ok(!p.query('.banner'),p.current())
 assert.deepEqual(await see(p,a),{revision:4,items:updated.map(x=>({...x,done:x.title==='手机任务'}))})
})

test('清单中已有重复序号，重新编号不影响不同事项的补传',async t=>{
 const p=phone(t),a=await p.cloud.web('alice')
 const tasks=[item('原云端任务'),{...item('其他项'),rank:1},item('旧手机任务')]
 await put(p,a,tasks)
 await p.login('alice')
 p.state.online=false
 await p.tap('完成 旧手机任务')
 await p.wait(()=>p.current().includes('已存本机'))
 const desktop=[{...tasks[0],title:'桌面新标题'},{...tasks[2],rank:1},{...tasks[1],rank:2}]
 await put(p,a,desktop,1)
 p.state.online=true
 p.signal('online')
 await p.wait(()=>!p.query('.banner')&&p.find('打开项目 桌面新标题'),'legacy rebase')
 assert.deepEqual(await see(p,a),{revision:3,items:[desktop[0],{...desktop[1],done:true},desktop[2]]})
})

test('网页撤销安卓授权后，下一次操作退出账号，不覆盖云端',async t=>{
 const task=item('仅云端'),p=phone(t),a=await p.cloud.web('alice')
 await put(p,a,[task])
 await p.login('alice')
 const devices=await (await p.cloud.fetch('/v1/devices',null,{headers:a})).json()
 const mobile=devices.devices.find(d=>d.label.includes('Android'))
 assert.ok(mobile)
 assert.equal((await p.cloud.post('devices',{action:'revoke',id:mobile.id},a)).status,200)
 await p.tap('完成 仅云端')
 await p.wait(()=>!p.state.key&&p.find('新建项目'),'signed out')
 assert.equal(p.state.profile,'')
 assert.doesNotMatch(p.current(),/仅云端/)
 assert.deepEqual(await see(p,a),{revision:1,items:[task]})
})

test('登录时断网可手动重试，有效授权只产生一次同步',async t=>{
 const task=item('手机离线'),p=phone(t,[task])
 const a=await p.cloud.web('alice')
 await start(p)
 p.state.online=false
 await p.authorize('alice')
 await p.wait(()=>p.find('重试'),'retry offer')
 assert.equal(p.state.key,'')
 assert.equal(p.state.writes,0)
 assert.equal((await see(p,a)).revision,0)
 p.state.online=true
 await p.tap('重试')
 await p.wait(()=>p.state.key&&p.find('打开项目 手机离线'),'retry login')
 assert.equal(p.state.writes,1)
 assert.deepEqual(await see(p,a),{revision:1,items:[task]})
})

test('断网时编辑，另一端改动同一条，联网提示核对并保留云端原件',async t=>{
 const task=item('冲突前'),p=phone(t),a=await p.cloud.web('alice')
 await put(p,a,[task])
 await p.login('alice')
 p.state.online=false
 await p.tap('完成 冲突前')
 await p.wait(()=>p.current().includes('已存本机'))
 const remote={...task,title:'电脑修改'}
 await put(p,a,[remote],1)
 p.state.online=true
 p.signal('online')
 await p.tap('有未同步的修改，点击处理')
 await p.tap('核对两端修改')
 await p.wait(()=>p.find('取消合并'))
 assert.match(p.current(),/电脑修改/)
 assert.match(p.current(),/冲突前/)
 await p.tap('取消合并')
 assert.deepEqual(await see(p,a),{revision:2,items:[remote]})
})

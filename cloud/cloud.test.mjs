import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import worker from './worker.mjs'
import {publicSite} from './generated/assets.mjs'
const host='https://cloud.test'
function fixture(t){
  const db=new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('drizzle/0000_cloud.sql',import.meta.url),'utf8'))
  db.exec(readFileSync(new URL('drizzle/0001_devices.sql',import.meta.url),'utf8'))
  db.exec(readFileSync(new URL('drizzle/0002_email.sql',import.meta.url),'utf8'))
  t.after(()=>db.close())
  const env={DB:{batch:async queries=>Promise.all(queries.map(q=>q.run())),prepare(sql){const stmt=db.prepare(sql)
    return {bind(...args){return {first:async()=>stmt.get(...args),all:async()=>({results:stmt.all(...args)}),run:async()=>({meta:stmt.run(...args)})}}}
  }}}
  function fetch(path,user,init={}){
    const headers=new Headers(init.headers)
    if(user)headers.set('oai-authenticated-user-id',user)
    return worker.fetch(new Request(host+path,{...init,headers}),env)
  }
  async function browser(user){
    const page=await fetch(publicSite?'/legacy':'/',user)
    assert.equal(page.status,200)
    const html=await page.text()
    const space=html.match(/data-cloud="([a-f0-9]{64})"/)[1]
    const headers={'x-todoflow-space':space,'content-type':'application/json'}
    return {
      html,space,
      devices:data=>fetch('/v1/devices',user,{headers,method:data?'POST':'GET',body:data?JSON.stringify(data):undefined}),
      clear:rev=>fetch('/v1/clear',user,{method:'DELETE',headers:{...headers,'x-confirm-clear':'clear-my-workspace','x-todoflow-revision':String(rev)}}),
      async get(revision){
        const h={...headers}
        if(revision!==undefined)h['x-todoflow-revision']=revision
        const r=await fetch('/v1/sync',user,{headers:h})
        assert.equal(r.status,200)
        return r.json()
      },
      put(data,as=user,origin=host){
        return fetch('/v1/sync',as,{method:'PUT',headers:{...headers,origin},body:JSON.stringify(data)})
      }
    }
  }
  return {fetch,browser}
}
function item(title,parent=null){
  return {id:crypto.randomUUID(),title,parent,done:false,paused:false,rank:0,color:1,deadline:null,note:'',symbol:null,character:null,deleted:null}
}
const change=(base,items)=>({base,items,op:crypto.randomUUID()})
test('未登录或缺少页面身份不能访问私人数据',async t=>{
  const {fetch,browser}=fixture(t)
  assert.equal((await fetch('/')).status,publicSite?200:401)
  assert.equal((await fetch('/v1/sync')).status,401)
  assert.equal((await fetch('/v1/sync','A')).status,403)
  const a=await browser('A')
  assert.equal((await a.put(change(0,[]),'A','https://other.test')).status,403)
  assert.equal((await a.put(change(0,[]),'B')).status,403)
  assert.equal((await a.put(change(0,[]),null)).status,401)
})
test('同一账号跨浏览器双向同步，另一账号和切换前的标签页隔离',async t=>{
  const {browser}=fixture(t)
  const win=await browser('A'),android=await browser('A'),other=await browser('B')
  assert.equal(win.space,android.space)
  assert.notEqual(win.space,other.space)
  assert.deepEqual(await win.get(),{revision:0,items:[]})
  const root=item('项目'),child=item('任务',root.id),sub=item('子项',child.id)
  const data=change(0,[root,child,sub])
  assert.equal((await win.put(data)).status,200)
  assert.deepEqual(await android.get(),{revision:1,items:data.items})
  assert.deepEqual(await win.get(1),{revision:1})
  assert.equal((await android.put(change(1,[root,child,{...sub,done:true}]))).status,200)
  assert.equal((await win.get()).items[2].done,true)
  assert.deepEqual(await other.get(),{revision:0,items:[]})
  assert.equal((await win.put(data,'B')).status,403)
})
test('首次并发写入只有一个成功，重复提交幂等且过期版本被拒绝',async t=>{
  const {browser}=fixture(t)
  const a=await browser('A'),b=await browser('A')
  const x=change(0,[item('清单一')]),y=change(0,[item('清单二')])
  const responses=await Promise.all([a.put(x),b.put(y)])
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409])
  const winner=responses[0].ok?x:y
  assert.equal((await b.put(winner)).status,200)
  assert.equal((await b.put(change(0,[]))).status,409)
  assert.deepEqual(await a.get(),{revision:1,items:winner.items})
})
test('拒绝无效层级、硬删除和将本地图片随清单上传',async t=>{
  const a=await fixture(t).browser('A')
  const root=item('项目')
  assert.equal((await a.put(change(0,[item('孤立',root.id)]))).status,422)
  assert.equal((await a.put(change(0,[{...root,image:'data:'}]))).status,422)
  assert.equal((await a.put(change(0,[root]))).status,200)
  assert.equal((await a.put(change(1,[]))).status,422)
  assert.equal((await a.get()).revision,1)
})
test('部署包内的脚本、样式、图标均可读取，页面不缓存，任意路径不能下载源文件',async t=>{
  const {browser,fetch}=fixture(t)
  const {html}=await browser('A')
  const paths=Array.from(html.matchAll(/(?:href|src)="(\/[^"]+)"/g),m=>m[1])
  assert(paths.some(p=>p.endsWith('.js'))&&paths.some(p=>p.endsWith('.css')))
  for(const path of paths){
    const resp=await fetch(path,'A')
    assert.equal(resp.status,200)
    assert.match(resp.headers.get('cache-control'),/no-store/)
    assert((await resp.arrayBuffer()).byteLength>0)
  }
  for(const path of ['/.openai/hosting.json','/worker/index.js','/drizzle/0000_cloud.sql'])
    assert.equal((await fetch(path,'A')).status,404)
})
if(publicSite){
 test('安卓与桌面共用账号空间，重新配对恢复各自草稿，换账号不会混用',async t=>{
  const {browser,fetch}=fixture(t)
  const a=await browser('a'),b=await browser('b')
  async function pair(user,label){
   const {key}=await user.devices({action:'add',label}).then(r=>r.json())
   const headers={authorization:'Bearer '+key,'content-type':'application/json'}
   const read=()=>fetch('/v1/sync',null,{headers}).then(r=>r.json())
   const write=data=>fetch('/v1/sync',null,{method:'PUT',headers,body:JSON.stringify(data)})
   return {read,write}
  }
  const phone=await pair(a,'Android'),pc=await pair(a,'Windows'),other=await pair(b,'Android')
  const id=(await phone.read()).workspace
  assert.match(id,/^[0-9a-f]{64}$/)
  assert.equal((await pc.read()).workspace,id)
  assert.notEqual((await other.read()).workspace,id)
  const data=change(0,[item('手机新建')])
  assert.equal((await phone.write(data)).status,200)
  assert.deepEqual((await pc.read()).items,data.items)
  assert.equal((await pc.write(change(1,[{...data.items[0],done:true}]))).status,200)
  assert.equal((await phone.read()).items[0].done,true)
  assert.deepEqual((await other.read()).items,[])
 })
 test('访客可访问登录和隐私说明，但无权查看或修改任何人的云端清单',async t=>{
  const {fetch}=fixture(t)
  const login=await (await fetch('/')).text()
  assert.match(login,/signin-with-chatgpt/)
  assert.match(login,/邮箱登录/)
  assert.doesNotMatch(login,/使用 ChatGPT 继续/)
  assert.doesNotMatch(login,/data-cloud=/)
  assert.match(await (await fetch('/privacy')).text(),/details open/)
  for(const route of ['/v1/sync','/v1/devices','/v1/clear'])
   assert.equal((await fetch(route)).status,401)
 })
 test('桌面设备可同步所属账号，无法读写其他账号或发放密钥，撤销即时生效',async t=>{
  const {browser,fetch}=fixture(t)
  const a=await browser('first'),b=await browser('second')
  const {key,id}=await (await a.devices({action:'add',label:'电脑'})).json()
  assert.match(key,/^tfd_[a-f0-9]{64}$/)
  const headers={authorization:'Bearer '+key,'content-type':'application/json'}
  const desktop=(data)=>fetch('/v1/sync',null,{method:data?'PUT':'GET',headers,body:data?JSON.stringify(data):undefined})
  assert.equal((await fetch('/v1/devices',null,{headers})).status,401)
  assert.equal((await fetch('/v1/sync','second',{headers})).status,403)
  assert.equal((await b.devices({action:'revoke',id})).status,404)
  assert.equal((await b.devices().then(r=>r.json())).devices.length,0)
  assert(!JSON.stringify(await a.devices().then(r=>r.json())).includes(key))
  const data=change(0,[item('桌面发起')])
  assert.equal((await desktop(data)).status,200)
  assert.deepEqual((await a.get()).items,data.items)
  assert.equal((await b.get()).revision,0)
  assert.equal((await a.put(change(1,[{...data.items[0],done:true}]))).status,200)
  assert((await (await desktop()).json()).items[0].done)
  assert.equal((await a.devices({action:'revoke',id})).status,200)
  assert.equal((await desktop()).status,401)
 })
 test('过期密钥失效，清空仅针对当前账号，其他标签页的过期内容不会恢复',async t=>{
  const {browser,fetch}=fixture(t)
  const a=await browser('a'),b=await browser('b')
  const grant=()=>a.devices({action:'add',label:'桌面'}).then(r=>r.json())
  const read=key=>fetch('/v1/sync',null,{headers:{authorization:'Bearer '+key}})
  const {key}=await grant()
  const now=Date.now()
  t.mock.method(Date,'now',()=>now+8*86400000)
  assert.equal((await read(key)).status,401)
  const next=await grant()
  const x=change(0,[item('公开站专用测试')])
  await a.put(x);await b.put(x)
  assert.equal((await a.clear(0)).status,409)
  assert.equal((await read(next.key)).status,200)
  assert.equal((await a.clear(1)).status,200)
  assert.equal((await read(next.key)).status,401)
  assert.deepEqual(await a.get(),{revision:2,items:[]})
  assert.equal((await a.put(x)).status,409)
  assert.equal((await b.get()).items.length,1)
 })
}

import {emailCredential} from '../client/src/email.mjs'
if(publicSite){
 function client(t){
  const {fetch,browser}=fixture(t)
  const send=(action,data,extra={})=>fetch('/v1/auth/'+action,undefined,{method:'POST',headers:{'content-type':'application/json',...extra},body:JSON.stringify(data)})
  const sync=(info,data)=>fetch('/v1/sync',null,{method:data?'PUT':'GET',headers:{'content-type':'application/json',...(info.space?{'x-todoflow-session':info.token,'x-todoflow-space':info.space}:{authorization:'Bearer '+info.token})},body:data?JSON.stringify(data):undefined})
  return {send,sync,browser,fetch}
 }
 test('邮箱与密码登录跨平台同步，并保留原有登录的独立清单',async t=>{
  const {send,sync,browser}=client(t)
  const creds=await emailCredential('QA@Example.test',crypto.randomUUID().slice(0,6))
  assert.equal(creds.email,'qa@example.test')
  const payload={...creds,client:'web'}
  const res=await send('register',payload)
  assert.equal(res.status,200)
  const web=await res.json()
  assert.match(web.token,/^tfw_/)
  assert.equal((await send('register',payload)).status,409)
  assert.equal((await send('login',{...payload,proof:'0'.repeat(64)})).status,401)
  const data=change(0,[item('邮箱测试')])
  assert.equal((await sync(web,data)).status,200)
  for(const name of ['Mac','Android','Windows']){
   const login=await send('login',{...creds,client:name})
   assert.equal(login.status,200)
   const device=await login.json()
   assert.match(device.token,/^tfd_/)
   assert.deepEqual((await sync(device).then(r=>r.json())).items,data.items)
   assert.equal((await send('logout',{}, {authorization:'Bearer '+device.token})).status,200)
   assert.equal((await sync(device)).status,401)
  }
  const other=await send('register',{...payload,email:'nobody@example.test'}).then(r=>r.json())
  assert.deepEqual((await sync(other).then(r=>r.json())).items,[])
  assert.equal((await sync({...web,space:other.space})).status,403)
  assert.deepEqual((await (await browser(creds.email)).get()).items,[])
  await send('logout',{}, {'x-todoflow-session':web.token})
  assert.equal((await sync(web)).status,401)
 })
 test('邮箱登录拒绝跨站提交、无效格式和过于频繁的尝试',async t=>{
  const {send}=client(t)
  const payload={email:'qa@example.test',proof:'0'.repeat(64),client:'web'}
  assert.equal((await send('login',payload,{origin:'https://test.invalid'})).status,403)
  assert.equal((await send('register',{...payload,email:'invalid'})).status,400)
  for(let i=0;i<15;i++)assert.equal((await send('login',payload)).status,401)
  assert.equal((await send('login',payload)).status,429)
 })
 test('旧登录与新入口独立，未通过验证无法打开任何清单数据',async t=>{
  const {fetch}=client(t)
  assert.match(await (await fetch('/','A')).text(),/邮箱登录/)
  assert.match(await (await fetch('/legacy','A')).text(),/data-cloud/)
  assert.equal((await fetch('/legacy')).status,302)
  assert.equal((await fetch('/v1/sync',null,{headers:{'x-todoflow-session':'bad'}})).status,401)
  for(const url of ['/app','/login.js','/email.mjs'])assert.equal((await fetch(url)).status,200)
 })
}

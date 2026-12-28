import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import worker from './worker.mjs'
import {publicSite,serviceOrigin} from './generated/assets.mjs'
const host='https://cloud.test'
function fixture(t){
  const db=new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('drizzle/0000_cloud.sql',import.meta.url),'utf8'))
  db.exec(readFileSync(new URL('drizzle/0001_devices.sql',import.meta.url),'utf8'))
  db.exec(readFileSync(new URL('drizzle/0002_email.sql',import.meta.url),'utf8'))
  db.exec(readFileSync(new URL('drizzle/0003_insights.sql',import.meta.url),'utf8'))
  db.exec(readFileSync(new URL('drizzle/0004_owner.sql',import.meta.url),'utf8'))
  db.exec(readFileSync(new URL('drizzle/0005_android.sql',import.meta.url),'utf8'))
  db.exec(readFileSync(new URL('drizzle/0006_mail_codes.sql',import.meta.url),'utf8'))
  t.after(()=>db.close())
  const env={LEGACY_EMAIL:'true',TRUST_SITES_IDENTITY:'true',DB:{batch:async queries=>Promise.all(queries.map(q=>q.run())),prepare(sql){const stmt=db.prepare(sql)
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
  return {fetch,browser,env,db}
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

// Use a local, deterministic provider response. No real Firebase identity or network access.
import {digest} from './devices.mjs'
import {report,prune,day} from './insights.mjs'
function isolated(t,provider){
 const {fetch,env,db}=fixture(t)
 delete env.LEGACY_EMAIL
 delete env.TRUST_SITES_IDENTITY
 Object.assign(env,{FIREBASE_PROJECT:'fixture-app',FIREBASE_KEY:'fixture',FIREBASE_APP:'test',OWNER_UID:'owner'})
 const issued=new Map(),now=Math.floor(Date.now()/1000)
 const token=(sub,patch={},user={})=>{
   const claims={sub,iss:'https://securetoken.google.com/fixture-app',aud:'fixture-app',exp:now+3600,
      auth_time:now,iat:now,email_verified:true,firebase:{sign_in_provider:'google.com'},...patch}
   const value='fixture.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.'+crypto.randomUUID()
   issued.set(value,{localId:sub,emailVerified:true,...user})
   return value
 }
 const mail={sent:[],codes:new Map()}
 t.mock.method(globalThis,'fetch',async(url,request)=>{
   if(provider&&!url.includes('accounts:lookup'))return provider(url,request,token)
   assert.equal(request.redirect,'manual')
   if(url==='https://api.cloudflare.com/client/v4/graphql'){
     return mail.analytics(request)
   }
   if(mail.unreachable)throw new TypeError('network')
   if(url==='https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=fixture'){
     mail.sent.push(JSON.parse(request.body))
     return Response.json({},{status:mail.status||200})
   }
   if(url==='https://identitytoolkit.googleapis.com/v1/accounts:signInWithEmailLink?key=fixture'){
     const {email,oobCode}=JSON.parse(request.body)
     const result=mail.codes.get(oobCode)
     mail.codes.delete(oobCode)
     return result&&result.email===email?Response.json(result):Response.json({},{status:400})
   }
   assert.equal(url,'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=fixture')
   const record=issued.get(JSON.parse(request.body).idToken)
   return record?Response.json({users:[record]}):Response.json({},{status:400})
 })
 const post=(route,body,headers={})=>fetch('/v1/'+route,null,{method:'POST',body:JSON.stringify(body),headers:{'content-type':'application/json',...headers}})
 const web=async user=>{const res=await post('auth/firebase',{token:token(user)});assert.equal(res.status,200)
   const {token:session,space}=await res.json()
   return {'x-todoflow-session':session,'x-todoflow-space':space,'content-type':'application/json'}
 }
 const sync=(headers,data,ctx)=>worker.fetch(new Request(host+'/v1/sync',{headers,method:data?'PUT':'GET',body:data?JSON.stringify(data):undefined}),env,ctx)
 return {post,token,fetch,env,db,web,sync,mail}
}
function ownerFixture(t){
 const ctx=isolated(t),{env,post,mail,token}=ctx
 delete env.OWNER_UID
 env.OWNER_EMAIL='owner@example.test'
 const request=async()=>{
  const r=await post('auth/admin-link',{email:env.OWNER_EMAIL,continueUrl:'https://other.invalid/'})
  assert.equal(r.status,200)
  const link=mail.sent.at(-1)
  assert.equal(link.requestType,'EMAIL_SIGNIN')
  assert.equal(link.canHandleCodeInApp,true)
  const url=new URL(link.continueUrl)
  assert.equal(url.origin,serviceOrigin)
  assert.ok(!url.href.includes('owner'))
  return url.searchParams.get('admin')
 }
 const issueCode=(sub,extra={},email=env.OWNER_EMAIL)=>{
   const code=crypto.randomUUID()
   const idToken=token(sub,{email,firebase:{sign_in_provider:'password'}})
   mail.codes.set(code,{localId:sub,email,idToken,...extra})
   return code
 }
 return {...ctx,request,issueCode}
}
test('后台邮件只发给预留地址，不回传邮箱或登录链接，限制频率和跨站请求',async t=>{
 const {post,fetch,mail,env,request}=ownerFixture(t)
 const path='auth/admin-link'
 assert.equal((await post(path,{email:env.OWNER_EMAIL},{origin:'https://elsewhere.test'})).status,403)
 const wrong=await post(path,{email:'test@example.test'})
 assert.deepEqual(await wrong.json(),{ok:true})
 assert.equal(mail.sent.length,0)
 const nonce=await request()
 assert.match(nonce,/^[0-9a-f-]{36}$/)
 assert.equal((await post(path,{email:env.OWNER_EMAIL})).status,429)
 assert.equal(mail.sent.length,1)
 for(const path of ['/','/?admin','/v1/config','/login.js','/ops.js']){
   const value=await (await fetch(path)).text()
   assert.ok(!value.includes(nonce)&&!value.includes(env.OWNER_EMAIL))
 }
})
test('邮件一次验证后只绑定一个 UID，拒绝重放、普通密码及同地址重建的账号',async t=>{
 const {post,token,issueCode,request,db,env}=ownerFixture(t)
 const nonce=await request(),code=issueCode('first')
 const admin=body=>post('auth/admin',body)
 const google=sub=>token(sub,{email:env.OWNER_EMAIL})
 assert.equal((await admin({token:google('first')})).status,403)
 assert.equal((await admin({nonce,code:'bad'})).status,403)
 assert.equal((await admin({nonce,code:issueCode('first',{mfaPendingCredential:'more'})})).status,403)
 assert.equal(db.prepare('SELECT COUNT(*) n FROM report_owner').get().n,0)
 const ok=await admin({nonce,code})
 assert.equal(ok.status,200)
 const result=await ok.json()
 assert.match(result.layout,/运营概览/)
 assert.ok(!JSON.stringify(result).includes(env.OWNER_EMAIL))
 assert.equal((await admin({nonce,code})).status,403)
 assert.equal((await admin({nonce,code:issueCode('first')})).status,403)
 assert.equal((await admin({token:token('first',{email:env.OWNER_EMAIL,firebase:{sign_in_provider:'password'}})})).status,403)
 assert.equal((await admin({token:google('first')})).status,200)
 assert.equal((await admin({token:google('second')})).status,403)
 db.exec("DELETE FROM login_limits")
 assert.equal((await admin({nonce:await request(),code:issueCode('second')})).status,403)
 assert.equal(db.prepare('SELECT COUNT(*) n FROM report_owner').get().n,1)
})
test('认证服务重定向或网络出错时拒绝继续并清理未发出的登录请求',async t=>{
 const {post,env,db,mail}=ownerFixture(t)
 for(const unreachable of [true,false]){
  db.exec('DELETE FROM login_limits')
  Object.assign(mail,{unreachable,status:307})
  const result=await post('auth/admin-link',{email:env.OWNER_EMAIL})
  assert.equal(result.status,503)
  assert.equal((await result.json()).error,unreachable?'mail_unreachable':'mail_failed')
  assert.equal(db.prepare('SELECT COUNT(*) n FROM report_links').get().n,0)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM report_owner').get().n,0)
 }
})
test('只有验证后的所有者可以触发用量查询，报表不含令牌，分析故障不影响登录',async t=>{
 const {post,request,issueCode,token,db,mail,env}=ownerFixture(t)
 Object.assign(env,{CF_ACCOUNT:'b'.repeat(32),CF_ANALYTICS_TOKEN:'fixture-read-only'})
 const auth=body=>post('auth/admin',body)
 let queries=0
 mail.analytics=({headers})=>{
   queries++
   assert.equal(headers.Authorization,'Bearer '+env.CF_ANALYTICS_TOKEN)
   if(queries===2)throw new TypeError('offline')
   return Response.json({data:{viewer:{accounts:[{
     workersInvocationsAdaptive:[{sum:{requests:340,errors:2}}],
     d1AnalyticsAdaptiveGroups:[{sum:{rowsRead:910,rowsWritten:12}}]
   }]}}})
 }
 const nonce=await request()
 assert.equal((await auth({token:token('ordinary')})).status,403)
 assert.equal((await auth({nonce,code:'invalid'})).status,403)
 assert.equal(queries,0)
 const mailLogin=await auth({nonce,code:issueCode('first')})
 assert.equal(mailLogin.status,200)
 const data=await mailLogin.json()
 assert.deepEqual(data.snapshot.usage,{requests:340,errors:2,reads:910,writes:12})
 for(const field of [env.CF_ACCOUNT,env.CF_ANALYTICS_TOKEN,env.OWNER_EMAIL,nonce]){
   assert.ok(!JSON.stringify(data).includes(field))
 }
 const googleLogin=await auth({token:token('first',{email:env.OWNER_EMAIL})})
 assert.equal(googleLogin.status,200)
 const {snapshot}=await googleLogin.json()
 assert.equal(queries,2)
 assert.equal(snapshot.usage,null)
 assert.equal(snapshot.ranges[30].total.verified,0)
 assert.equal(db.prepare('SELECT count(*) n FROM report_owner').get().n,1)
})
test('后台过期链接、配置冲突和投递失败均不产生授权',async t=>{
 const {post,env,request,issueCode,db,mail}=ownerFixture(t)
 const nonce=await request()
 env.OWNER_UID='preconfigured'
 assert.equal((await post('auth/admin',{nonce,code:issueCode('other')})).status,403)
 delete env.OWNER_UID
 await prune(env.DB,Date.now()+910000)
 assert.equal((await post('auth/admin',{nonce,code:issueCode('first')})).status,403)
 mail.status=400
 assert.equal((await post('auth/admin-link',{email:env.OWNER_EMAIL})).status,503)
 for(const name of ['report_owner','report_links'])assert.equal(db.prepare('SELECT COUNT(*) n FROM '+name).get().n,0)
})
test('独立部署忽略平台身份头，禁用旧注册，未验证、已撤销或错误项目均不能登录',async t=>{
 const {token,post,fetch,env}=isolated(t)
 assert.equal((await fetch('/v1/sync','owner')).status,401)
 assert.equal((await post('auth/register',{})).status,403)
 const configuration=await (await fetch('/v1/config')).json()
 assert.equal(configuration.sites,false)
 assert.ok(!JSON.stringify(configuration).includes('owner'))
 for(const v of ['a.b.c',token('a',{aud:'other'}),token('a',{iss:'other'}),token('a',{email_verified:false}),
    token('a',{exp:1}),token('a',{iat:Date.now()}),token('a',{}, {disabled:true}),token('a',{}, {emailVerified:false}),
    token('a',{}, {validSince:String(Date.now()/1000+100)}),token('a',{}, {localId:'other'})])
    assert.equal((await post('auth/firebase',{token:v})).status,401)
 const verified=token('a',{firebase:{sign_in_provider:'password'}})
 assert.equal((await post('auth/firebase',{token:verified})).status,200)
 delete env.FIREBASE_APP
 assert.equal((await post('auth/firebase',{token:verified})).status,503)
})
test('后台只允许最近验证的指定 Google UID，汇总中不含清单、授权、UID 和设备编号',async t=>{
 const {fetch,web,sync,post,token,env}=isolated(t)
 const a=await web('ordinary')
 const task=item('绝不能出现在运营数据中')
 assert.equal((await sync(a,change(0,[task]))).status,200)
 assert.equal((await fetch('/ops.html')).status,404)
 for(const v of [token('ordinary'),token('owner',{firebase:{sign_in_provider:'password'}}),token('owner',{auth_time:1})]){
   const denied=await post('auth/admin',{token:v})
   assert.equal(denied.status,403)
   assert.ok(!(await denied.text()).includes('运营概览'))
 }
 const controller=token('owner')
 const res=await post('auth/admin',{token:controller})
 assert.equal(res.status,200)
 assert.match(res.headers.get('cache-control'),/no-store/)
 const {snapshot,layout}=await res.json()
 assert.match(layout,/运营概览/)
 assert.deepEqual(Object.keys(snapshot.ranges),['7','30','90'])
 assert.equal(snapshot.ranges[7].total.spaces,1)
 assert.equal(snapshot.usage,null)
 for(const s of [task.title,task.id,'ordinary',controller,a['x-todoflow-session'],a['x-todoflow-space']])
   assert.ok(!JSON.stringify(snapshot).includes(s))
 delete env.OWNER_UID
 assert.equal((await post('auth/admin',{token:controller})).status,403)
})
test('三端与网页使用同一账号，授权只能兑换一次，另一账号看不到内容',async t=>{
 const {web,sync,post,token}=isolated(t)
 const a=await web('a'),other=await web('b')
 const task=item('三端同步')
 assert.equal((await sync(a,change(0,[task]))).status,200)
 for(const client of ['Android','Mac','Windows']){
   const secret=await digest(crypto.randomUUID()),challenge=await digest(secret)
   const approve=()=>post('auth/firebase',{token:token('a'),challenge})
   const redeem=()=>post('auth/redeem',{secret,client})
   assert.equal((await approve()).status,200)
   const result=await Promise.all([redeem(),redeem()])
   assert.deepEqual(result.map(r=>r.status).sort(),[200,401])
   assert.equal((await approve()).status,409)
   const {token:key}=await result.find(r=>r.ok).json()
   const data=await (await sync({authorization:'Bearer '+key})).json()
   assert.equal(data.delta,true)
   assert.deepEqual(data.items,[task])
 }
 assert.deepEqual((await (await sync(other)).json()).items,[])
 assert.equal((await web('a'))['x-todoflow-space'],a['x-todoflow-space'])
})
test('三端邮箱密码与 Google 登录共用 UID，邮箱文字相同也不能跨 UID 认领清单',async t=>{
 const {token,post,sync,web}=isolated(t)
 const email='person@example.org',grantFor=async(client,uid,provider,verified=true)=>{
   const secret=await digest(crypto.randomUUID()),challenge=await digest(secret)
   const signed=token(uid,{email,email_verified:verified,firebase:{sign_in_provider:provider}},{email,emailVerified:verified})
   const approved=await post('auth/firebase',{token:signed,challenge})
   assert.equal(approved.status,verified?200:401)
   const grant=await post('auth/redeem',{secret,client})
   assert.equal(grant.status,verified?200:401)
   if(verified)return {authorization:'Bearer '+(await grant.json()).token,'content-type':'application/json'}
 }
 const original=await web('member')
 const initial=item('我的清单')
 assert.equal((await sync(original,change(0,[initial]))).status,200)
 for(const client of ['Windows','Mac','Android']){
   await grantFor(client,'member','password',false)
   for(const provider of ['password','google.com']){
     const grant=await grantFor(client,'member',provider)
     const snap=await (await sync(grant)).json()
     assert.deepEqual(snap.items,[initial])
   }
   const other=await grantFor(client,'different','password')
   assert.deepEqual((await (await sync(other)).json()).items,[])
 }
})
test('清空时撤销未兑换的许可，超时后也不能兑换',async t=>{
 const {web,post,fetch,token}=isolated(t)
 const headers=await web('a')
 async function pair(uid){
   const secret=await digest(crypto.randomUUID()),challenge=await digest(secret)
   assert.equal((await post('auth/firebase',{token:token(uid),challenge})).status,200)
   return ()=>post('auth/redeem',{secret,client:'Android'})
 }
 const a=await pair('a'),b=await pair('b'),c=await pair('c')
 const clear=await fetch('/v1/clear',null,{method:'DELETE',headers:{...headers,'x-confirm-clear':'clear-my-workspace','x-todoflow-revision':'0'}})
 assert.equal(clear.status,200)
 assert.equal((await a()).status,401)
 assert.equal((await b()).status,200)
 const now=Date.now()
 t.mock.method(Date,'now',()=>now+181000)
 assert.equal((await c()).status,401)
})
test('增量写入幂等，拒绝过期、冲突、孤立项和重复编号，空轮询不计活跃',async t=>{
 const {sync,web,env}=isolated(t)
 const a=await web('changes'),x=item('根'),y=item('子项',x.id)
 const pending=[],ctx={waitUntil:p=>pending.push(p)}
 await sync(a,change(0,[x,y]),ctx)
 const changed={...y,done:true},delta={base:1,op:crypto.randomUUID(),changes:[changed]}
 for(let i=0;i<2;i++)assert.equal((await sync(a,delta,ctx)).status,200)
 assert.equal((await sync(a,{...delta,op:crypto.randomUUID()},ctx)).status,409)
 for(const bad of [{changes:[x,x]},{changes:[{...x,parent:y.id}]},{changes:[]},{items:[x,y],changes:[x]}])
   assert.ok([400,422].includes((await sync(a,{...delta,op:crypto.randomUUID(),base:2,...bad})).status))
 const poll=rev=>sync({...a,'x-todoflow-revision':String(rev)},undefined,ctx).then(r=>r.json())
 assert.deepEqual(await poll(2),{revision:2})
 assert.deepEqual(await poll(1),{revision:2,items:[x,changed]})
 await Promise.all(pending)
 const r=await report(env.DB,7)
 assert.equal(r.active,1)
 assert.deepEqual(Object.fromEntries(r.metrics.map(m=>[m.metric,m.total])),{write:3,conflict:1,pull:1})
})
test('设备统计按日去重，按数字比较版本，留存到期清理，拒收额外字段和跨站点击',async t=>{
 const {post,env,db}=isolated(t)
 const installation=crypto.randomUUID(),start=Date.now()
 let offset=0
 t.mock.method(Date,'now',()=>start+offset*86400000)
 const sample=(version,extra={})=>post('auth/usage',{platform:'Android',version,installation,...extra})
 for(const extra of [{note:'私人'},{platform:'iOS'},{installation:'x'},{version:'3.2'}])assert.equal((await sample('0.4.0',extra)).status,400)
 for(const [d,v] of [[0,'0.9.0'],[0,'0.9.0'],[1,'0.10.0'],[1,'0.10.0'],[7,'0.9.1'],[30,'1.0.0']]){
   offset=d
   assert.equal((await sample(v)).status,200)
 }
 const click=origin=>post('download',{platform:'Windows',version:'0.4.0'},{origin,'content-type':'text/plain'})
 assert.equal((await click('https://other.test')).status,403)
 env.DOWNLOAD_ORIGIN='https://download.test'
 assert.equal((await click(env.DOWNLOAD_ORIGIN)).status,200)
 const r=await report(env.DB,90)
 assert.deepEqual(r.daily.map(d=>d.n),[1,1,1,1])
 assert.equal(r.retention[0].first,day(start))
 for(const k of ['d1','d7','d30'])assert.equal(r.retention[0][k],1)
 assert.equal(r.versions[0].version,'1.0.0')
 assert.equal(r.upgrades,1)
 assert.equal(r.changes.find(c=>c.version==='0.10.0').direction,'升级')
 assert.equal(r.changes.find(c=>c.version==='0.9.1').direction,'回退')
 assert.equal(r.metrics[0].total,1)
 assert.ok(!JSON.stringify(db.prepare('SELECT * FROM activity_days').all()).includes(installation))
 offset=180
 await prune(env.DB)
 assert.equal(db.prepare('SELECT count(*) n FROM activity_days').get().n,3)
})
test('安卓同机登录只允许原应用领取一次，并用 Google 资料显示头像',async t=>{
 const {post,token,db,web,sync}=isolated(t)
 const headers=await web('mobile')
 const task=item('手机样例')
 assert.equal((await sync(headers,change(0,[task]))).status,200)
 const secret=await digest(crypto.randomUUID()),challenge=await digest(secret)
 const photo='https://lh3.googleusercontent.com/a/example=s96-c'
 const verified=token('mobile',{},{
   email:'mobile@example.test',displayName:'备用昵称',providerUserInfo:[
     {providerId:'google.com',displayName:'晨光',photoUrl:photo}
   ]
 })
 const login=await post('auth/android-login',{token:verified,challenge,profile:{name:'ignore'}})
 assert.equal(login.status,200)
 const result=await login.json()
 assert.deepEqual(Object.keys(result),['ticket'])
 const {ticket}=result
 assert.match(ticket,/^[a-f0-9]{64}$/)
 const row=()=>db.prepare('SELECT * FROM device_approvals').get()
 assert.ok(!JSON.stringify(row()).includes(ticket))
 assert.ok(!JSON.stringify(row()).includes('mobile@example.test'))
 assert.equal((await post('auth/redeem',{secret,client:'Android'})).status,401)
 assert.equal((await post('auth/android-redeem',{secret})).status,400)
 assert.equal((await post('auth/android-redeem',{secret:'f'.repeat(64),ticket})).status,401)
 assert.equal((await post('auth/android-redeem',{secret,ticket:'f'.repeat(64)})).status,401)
 const redeem=()=>post('auth/android-redeem',{secret,ticket})
 const responses=await Promise.all([redeem(),redeem()])
 assert.deepEqual(responses.map(r=>r.status).sort(),[200,401])
 const {profile,token:key}=await responses.find(r=>r.ok).json()
 assert.deepEqual(profile,{name:'晨光',hint:'m•••@example.test',photo,provider:'Google'})
 assert.match(key,/^tfd_/)
 assert.deepEqual((await (await sync({authorization:'Bearer '+key})).json()).items,[task])
 assert.equal(row(),undefined)
})
test('安卓只使用已验证账号，邮箱登录不读取绑定 Google 的头像，拒绝非 Google 图片',async t=>{
 const {post,token}=isolated(t)
 const secret='b'.repeat(64),challenge=await digest(secret)
 const grant=async user=>post('auth/android-login',{token:user,challenge})
 assert.equal((await grant(token('stale',{auth_time:1}))).status,400)
 assert.equal((await grant(token('unverified',{},{emailVerified:false}))).status,401)
 assert.equal((await post('auth/android-login',{token:token('no-challenge')})).status,400)
 for(const [provider,photoUrl] of [['password','https://lh3.googleusercontent.com/a/avatar'],['google.com','https://lh3.googleusercontent.com.example.test/img'],['google.com','data:text/html,foo'],['google.com','']]){
   const result=await grant(token('other',{firebase:{sign_in_provider:provider}},
     {email:'t@example.test',displayName:'测试',photoUrl}))
   const {ticket}=await result.json()
   const res=await post('auth/android-redeem',{secret,ticket})
   const {profile}=await res.json()
   assert.equal(profile.photo,'')
   assert.equal(profile.name,provider==='password'?'':'测试')
   assert.equal(profile.hint,'t•••@example.test')
 }
})
test('安卓临时授权过期、清空后失效，定时清理未领取资料',async t=>{
 const {post,token,web,fetch,db,env}=isolated(t)
 const secret='1'.repeat(64),challenge=await digest(secret)
 const grant=async uid=>{
   const {ticket}=await (await post('auth/android-login',{token:token(uid),challenge})).json()
   return ()=>post('auth/android-redeem',{ticket,secret})
 }
 const a=await grant('a'),b=await grant('b')
 const headers=await web('a')
 assert.equal((await fetch('/v1/clear',null,{method:'DELETE',headers:{...headers,'x-confirm-clear':'clear-my-workspace','x-todoflow-revision':'0'}})).status,200)
 assert.equal((await a()).status,401)
 const now=Date.now()+181000
 t.mock.method(Date,'now',()=>now)
 assert.equal((await b()).status,401)
 await prune(env.DB,now)
 assert.equal(db.prepare('SELECT count(*) AS n FROM device_approvals').get().n,0)
})
test('安卓应用链接只关联正式签名，登录和返回页不允许缓存',async t=>{
 const {fetch}=isolated(t)
 const r=await fetch('/.well-known/assetlinks.json')
 assert.equal(r.status,200)
 const [app]=await r.json()
 assert.equal(app.target.package_name,'local.todoflow.next')
 assert.deepEqual(app.target.sha256_cert_fingerprints,['88:57:D4:A3:DF:C8:10:47:47:55:DE:8F:77:20:1F:A4:4E:96:0A:2A:8B:9E:2C:5A:F0:97:5F:CA:C0:D1:23:38'])
 for(const path of ['/android/login','/android/return']){
   const page=await fetch(path)
   assert.match(page.headers.get('cache-control'),/no-store/)
   assert.match(await page.text(),/id="openApp"/)
 }
})

async function mailbox(t){
 const messages=new Map()
 const app=isolated(t,(url,request,issueToken)=>{
   assert.equal(request.redirect,'error')
   if(url==='https://api.resend.com/emails'){
     const data=JSON.parse(request.body)
     if(data.to[0]==='fail@example.com')return new Response(null,{status:500})
     messages.set(data.to[0],data.text.match(/\b\d{6}\b/)[0])
     return Response.json({id:'test'})
   }
   if(url==='https://oauth2.googleapis.com/token')return Response.json({access_token:'stub'})
   const data=JSON.parse(request.body)
   if(url.endsWith('accounts:sendOobCode')){
     assert.equal(data.requestType,'EMAIL_SIGNIN')
     assert.equal(data.returnOobLink,true)
     assert.equal(data.targetProjectId,'fixture-app')
     assert.equal(request.headers.Authorization,'Bearer stub')
     return Response.json({oobLink:'https://fixture-app.firebaseapp.com/__/auth/action?oobCode=server-only'})
   }
   assert.match(url,/accounts:signInWithEmailLink\?key=fixture$/)
   assert.equal(data.oobCode,'server-only')
   const email=data.email==='mismatch@example.com'?'other@example.com':data.email
   return Response.json({idToken:issueToken('same-uid',{email,firebase:{sign_in_provider:'password'}})})
 })
 const signer=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,
   publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify'])
 Object.assign(app.env,{LOGIN_MAIL_ENABLED:'true',LOGIN_MAIL_KEY:crypto.randomUUID(),RESEND_API_KEY:'test-only',
   LOGIN_MAIL_FROM:'login@example.com',FIREBASE_SIGNER_EMAIL:'worker@example.com',
   FIREBASE_SIGNER_KEY:Buffer.from(await crypto.subtle.exportKey('pkcs8',signer.privateKey)).toString('base64')})
 const send=async(email,challenge,android=false)=>{
   const res=await app.post('auth/mail-send',{email,challenge,android})
   assert.equal(res.status,200)
   const body=await res.json()
   assert.deepEqual(Object.keys(body),['requestId'])
   const code=messages.get(email)
   assert.match(code,/^\d{6}$/)
   return {...body,email,challenge,code,android}
 }
 return {...app,send,verify:data=>app.post('auth/mail-verify',data)}
}
test('邮箱验证码仅在服务已配置时启用，邮件失败和跨站请求不能签发会话',async t=>{
 const {post,fetch,env,db}=await mailbox(t)
 const config=async()=>await (await fetch('/v1/config')).json()
 assert.equal((await config()).mailCode,true)
 assert.equal((await post('auth/mail-send',{email:'fail@example.com'})).status,503)
 assert.equal(db.prepare('SELECT COUNT(*) n FROM login_mail_codes').get().n,0)
 assert.equal((await post('auth/mail-send',{email:'a@example.com'},{origin:'https://outside.test'})).status,403)
 assert.equal((await post('auth/mail-send',{email:'a@example.com',challenge:'bad'})).status,400)
 delete env.RESEND_API_KEY
 assert.equal((await config()).mailCode,false)
 assert.equal((await post('auth/mail-send',{email:'a@example.com'})).status,503)
 assert.equal((await post('auth/mail-verify',{})).status,503)
})
test('邮箱与 Google 使用同一 Firebase UID，Windows、Mac 和 Android 读写同一空间',async t=>{
 const {web,send,verify,post,sync}=await mailbox(t)
 const google=await web('same-uid')
 const mail=await (await verify(await send('first@example.com'))).json()
 assert.equal(mail.space,google['x-todoflow-space'])
 assert.equal((await sync(google,change(0,[item('同步检查')]))).status,200)
 for(const client of ['Windows','Mac','Android']){
  const secret=await digest(crypto.randomUUID()),challenge=await digest(secret)
  const code=await send(client.toLowerCase()+'@example.com',challenge)
  assert.equal((await verify({...code,challenge:await digest('another')})).status,401)
  const results=await Promise.all([verify(code),verify(code)])
  assert.deepEqual(results.map(r=>r.status).sort(),[200,401])
  const redeem=()=>post('auth/redeem',{secret,client})
  const grant=await (await redeem()).json()
  assert.equal((await redeem()).status,401)
  const headers={authorization:'Bearer '+grant.token,'content-type':'application/json'}
  const snapshot=await (await sync(headers)).json()
  assert.equal(snapshot.items[0].title,'同步检查')
  assert.equal((await sync(headers,change(snapshot.revision,[...snapshot.items,item(client)]))).status,200)
 }
 assert.deepEqual((await (await sync(google)).json()).items.map(n=>n.title),['同步检查','Windows','Mac','Android'])
})
test('邮箱验证码限制频率、地址、有效期和次数，身份不匹配时拒绝',async t=>{
 const {send,verify,post,db}=await mailbox(t)
 const data=await send('user@example.com')
 assert.equal((await post('auth/mail-send',{email:'USER@example.com'})).status,429)
 assert.equal((await verify({...data,email:'another@example.com'})).status,401)
 const bad=data.code==='123456'?'123457':'123456'
 for(let i=0;i<5;i++)assert.equal((await verify({...data,code:bad})).status,401)
 assert.equal((await verify(data)).status,401)
 assert.equal((await verify(await send('mismatch@example.com'))).status,401)
 const old=await send('old@example.com')
 const start=Date.now()
 t.mock.method(Date,'now',()=>start+61000)
 const newer=await send(old.email)
 assert.equal((await verify(old)).status,401)
 t.mock.method(Date,'now',()=>start+365000)
 assert.equal((await verify(newer)).status,401)
 assert.equal(db.prepare('SELECT COUNT(*) n FROM desktop_devices').get().n,0)
})

test('安卓邮箱验证码仅能换取本机票据，不能转为普通桌面授权',async t=>{
 const {post,send,verify}=await mailbox(t)
 const secret=await digest(crypto.randomUUID()),challenge=await digest(secret)
 const code=await send('phone@example.com',challenge,true)
 assert.equal((await verify({...code,android:false})).status,401)
 const result=await verify(code)
 assert.equal(result.status,200)
 const {ticket}=await result.json()
 assert.match(ticket,/^[a-f0-9]{64}$/)
 assert.equal((await post('auth/redeem',{secret,client:'Android'})).status,401)
 const redeem=()=>post('auth/android-redeem',{secret,ticket})
 const grant=await redeem()
 assert.equal(grant.status,200)
 assert.equal((await grant.json()).profile.provider,'邮箱')
 assert.equal((await redeem()).status,401)
})

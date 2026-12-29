import assert from 'node:assert/strict'
import {test} from 'node:test'
import {serviceOrigin} from './generated/assets.mjs'
import {isolated,item,change} from './test-fixture.mjs'
import {emailCredential} from '../client/src/email.mjs'
import {report,prune,day} from './insights.mjs'
import {sendSmtp} from './mailProvider.mjs'
import {mailReady,smtpReady} from './mailCode.mjs'

test('未登录、伪造平台头或缺少页面身份不能访问私人数据',async t=>{
  const {fetch,browser}=isolated(t)
  assert.equal((await fetch('/')).status,200)
  assert.equal((await fetch('/v1/sync')).status,401)
  assert.equal((await fetch('/v1/sync',{headers:{'oai-authenticated-user-id':'owner'}})).status,401)
  assert.equal((await fetch('/legacy')).status,404)
  const a=await browser('user-a')
  const b=await browser('user-b')
  assert.equal((await a.put(change(0,[]),a.headers,'https://other.test')).status,403)
  assert.equal((await a.put(change(0,[]),b.space)).status,403)
  assert.equal((await fetch('/v1/sync',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(change(0,[]))})).status,401)
})
test('同一账号跨浏览器双向同步，另一账号和切换前的标签页隔离',async t=>{
  const {browser}=isolated(t)
  const win=await browser('user-a'),android=await browser('user-a'),other=await browser('user-b')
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
  assert.equal((await win.put(data,other.space)).status,403)
})
test('首次并发写入只有一个成功，重复提交幂等且过期版本被拒绝',async t=>{
  const {browser}=isolated(t)
  const a=await browser('user-a'),b=await browser('user-a')
  const x=change(0,[item('清单一')]),y=change(0,[item('清单二')])
  const responses=await Promise.all([a.put(x),b.put(y)])
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409])
  const winner=responses[0].ok?x:y
  assert.equal((await b.put(winner)).status,200)
  assert.equal((await b.put(change(0,[]))).status,409)
  assert.deepEqual(await a.get(),{revision:1,items:winner.items})
})
test('拒绝无效层级、硬删除和将本地图片随清单上传',async t=>{
  const a=await isolated(t).browser('user-a')
  const root=item('项目')
  assert.equal((await a.put(change(0,[item('孤立',root.id)]))).status,422)
  assert.equal((await a.put(change(0,[{...root,image:'data:'}]))).status,422)
  assert.equal((await a.put(change(0,[root]))).status,200)
  assert.equal((await a.put(change(1,[]))).status,422)
  assert.equal((await a.get()).revision,1)
})
test('部署包内的脚本、样式、图标均可读取，页面不缓存，任意路径不能下载源文件',async t=>{
  const {browser,fetch}=isolated(t)
  const {html}=await browser('user-a')
  assert.match(html,/data-email="true"/)
  const paths=Array.from(html.matchAll(/(?:href|src)="(\/[^"]+)"/g),m=>m[1])
  assert(paths.some(p=>p.endsWith('.js'))&&paths.some(p=>p.endsWith('.css')))
  for(const path of paths){
    const resp=await fetch(path)
    assert.equal(resp.status,200)
    assert.match(resp.headers.get('cache-control'),/no-store/)
    assert((await resp.arrayBuffer()).byteLength>0)
  }
  for(const path of ['/.openai/hosting.json','/worker/index.js','/drizzle/0000_cloud.sql','/ops.html','/login.html'])
    assert.equal((await fetch(path)).status,404)
})
test('安卓与桌面共用账号空间，重新配对恢复各自草稿，换账号不会混用',async t=>{
  const {browser,fetch}=isolated(t)
  const a=await browser('user-a'),b=await browser('user-b')
  async function pair(user,label){
   const {key}=await user.devices({action:'add',label}).then(r=>r.json())
   const headers={authorization:'Bearer '+key,'content-type':'application/json'}
   const read=()=>fetch('/v1/sync',{headers}).then(r=>r.json())
   const write=data=>fetch('/v1/sync',{method:'PUT',headers,body:JSON.stringify(data)})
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
test('访客可访问登录和隐私说明，默认不含 Google 登录，且无权访问云端清单',async t=>{
  const {fetch}=isolated(t)
  const login=await (await fetch('/')).text()
  assert.match(login,/邮箱登录/)
  assert.match(login,/邮箱注册/)
  assert.match(login,/密码登录/)
  assert.match(login,/验证码登录/)
  assert.doesNotMatch(login,/使用 Google 账号继续/)
  assert.match(login,/id="google" hidden/)
  assert.doesNotMatch(login,/data-cloud=/)
  assert.doesNotMatch((await fetch('/')).headers.get('content-security-policy'),/gstatic\.com/)
  assert.match((await fetch('/?admin')).headers.get('content-security-policy'),/gstatic\.com/)
  assert.match(await (await fetch('/privacy')).text(),/details open/)
  for(const route of ['/v1/sync','/v1/devices','/v1/clear'])
   assert.equal((await fetch(route)).status,401)
  for(const url of ['/app','/login.js','/email.mjs'])assert.equal((await fetch(url)).status,200)
  assert.equal((await fetch('/v1/sync',{headers:{'x-todoflow-session':'bad'}})).status,401)
})
test('桌面设备可同步所属账号，无法读写其他账号或发放密钥，撤销即时生效',async t=>{
  const {browser,fetch}=isolated(t)
  const a=await browser('first'),b=await browser('second')
  const {key,id}=await (await a.devices({action:'add',label:'电脑'})).json()
  assert.match(key,/^tfd_[a-f0-9]{64}$/)
  const headers={authorization:'Bearer '+key,'content-type':'application/json'}
  const desktop=(data)=>fetch('/v1/sync',{method:data?'PUT':'GET',headers,body:data?JSON.stringify(data):undefined})
  assert.equal((await fetch('/v1/devices',{headers})).status,401)
  assert.equal((await fetch('/v1/sync',{headers:{...headers,'x-todoflow-space':b.space}})).status,403)
  assert.equal((await b.devices({action:'revoke',id})).status,404)
  const bDevices=(await b.devices().then(r=>r.json())).devices
  assert.equal(bDevices.length,1)
  assert.ok(!bDevices.some(d=>d.id===id))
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
  const {browser,fetch,db}=isolated(t)
  const a=await browser('user-a'),b=await browser('user-b')
  const grant=()=>a.devices({action:'add',label:'桌面'}).then(r=>r.json())
  const read=key=>fetch('/v1/sync',{headers:{authorization:'Bearer '+key}})
  const {key,id}=await grant()
  db.prepare('UPDATE desktop_devices SET expires_ms=? WHERE device_id=?').run(Date.now()-1000,id)
  assert.equal((await read(key)).status,401)
  const next=await grant()
  const x=change(0,[item('公开站专用测试')])
  await a.put(x);await b.put(x)
  assert.equal((await a.clear(0)).status,409)
  assert.equal((await read(next.key)).status,200)
  assert.equal((await a.clear(1)).status,200)
  assert.equal((await read(next.key)).status,401)
  const aFresh=await browser('user-a')
  assert.deepEqual(await aFresh.get(),{revision:2,items:[]})
  assert.equal((await aFresh.put(x)).status,409)
  assert.equal((await b.get()).items.length,1)
})
test('会话默认有效期 90 天并在活跃使用时自动滑动续期',async t=>{
  const {post,sendOtp,sync,db}=isolated(t)
  const email='renew@example.test'
  const otp=await sendOtp(email,'register','Android')
  const creds=await emailCredential(email,'renew-pass-123')
  const reg=await (await post('auth/register',{...creds,code:otp.code,requestId:otp.requestId,client:'Android'})).json()
  const now=Date.now(),day=86400000
  assert.ok(reg.expires-now>=89*day&&reg.expires-now<=91*day)
  // 将到期时间调至只剩 60 天（已超过 15 天续期阈值），同步请求应自动延长至约 90 天
  db.prepare('UPDATE desktop_devices SET expires_ms=? WHERE device_id=?').run(now+60*day,reg.id)
  const pending=[]
  const res=await sync({authorization:'Bearer '+reg.token},undefined,{waitUntil:p=>pending.push(p)})
  assert.equal(res.status,200)
  await Promise.all(pending)
  const row=db.prepare('SELECT expires_ms FROM desktop_devices WHERE device_id=?').get(reg.id)
  assert.ok(row.expires_ms-now>=89*day)
  // 若未达到 15 天续期阈值，不触发写入
  const fixed=now+85*day
  db.prepare('UPDATE desktop_devices SET expires_ms=? WHERE device_id=?').run(fixed,reg.id)
  pending.length=0
  assert.equal((await sync({authorization:'Bearer '+reg.token},undefined,{waitUntil:p=>pending.push(p)})).status,200)
  await Promise.all(pending)
  assert.equal(db.prepare('SELECT expires_ms FROM desktop_devices WHERE device_id=?').get(reg.id).expires_ms,fixed)
})
test('四端统一邮箱注册（设密码+验证码），登录后密码/验证码自由切换并共享同一账号',async t=>{
  const {post,sendOtp,sync,db}=isolated(t)
  const email='QA@Example.test'
  const creds=await emailCredential(email,'my-pass-1234')
  assert.equal(creds.email,'qa@example.test')

  // 未注册邮箱不能发登录或重置验证码
  assert.equal((await sendOtp(email,'login','web')).status,404)
  assert.equal((await sendOtp(email,'reset','web')).status,404)

  // 发送注册验证码并完成注册
  const regOtp=await sendOtp(email,'register','web')
  assert.equal(regOtp.status,200)
  assert.match(regOtp.subject,/注册/)
  // 注册验证码不能用于登录接口
  assert.equal((await post('auth/email-login',{email:creds.email,code:regOtp.code,requestId:regOtp.requestId,client:'web'})).status,401)

  const regRes=await post('auth/register',{...creds,code:regOtp.code,requestId:regOtp.requestId,client:'web'})
  assert.equal(regRes.status,200)
  const web=await regRes.json()
  assert.match(web.token,/^tfw_/)
  assert.equal(web.hint,'qa@example.test')
  // 验证码单次消费，不能重放
  assert.equal((await post('auth/register',{...creds,code:regOtp.code,requestId:regOtp.requestId,client:'web'})).status,401)
  // 已注册邮箱拒绝重复发送注册验证码
  assert.equal((await sendOtp(email,'register','web')).status,409)

  // 在网页端写入待办
  const webHeaders={'x-todoflow-session':web.token,'x-todoflow-space':web.space,'content-type':'application/json'}
  const data=change(0,[item('四端统一邮箱同步')])
  assert.equal((await sync(webHeaders,data)).status,200)

  // 密码登录：错密码拒绝，正确密码在三端均可登录并读取同一份清单
  assert.equal((await post('auth/login',{...creds,proof:'0'.repeat(64),client:'Windows'})).status,401)
  for(const client of ['Windows','Mac','Android']){
    const login=await post('auth/login',{...creds,client})
    assert.equal(login.status,200)
    const device=await login.json()
    assert.match(device.token,/^tfd_/)
    assert.deepEqual(device.profile,{provider:'邮箱',name:'',hint:'qa@example.test',photo:''})
    const headers={authorization:'Bearer '+device.token,'content-type':'application/json'}
    const snap=await (await sync(headers)).json()
    assert.deepEqual(snap.items,data.items)
    assert.equal((await post('auth/logout',{},{authorization:'Bearer '+device.token})).status,200)
    assert.equal((await sync(headers)).status,401)
  }

  // 验证码登录：推进冷却时间后发送登录验证码，任意端均可自由改用验证码登录
  const start=Date.now()
  t.mock.method(Date,'now',()=>start+65000)
  const loginOtp=await sendOtp(email,'login','Android')
  assert.equal(loginOtp.status,200)
  assert.match(loginOtp.subject,/登录/)
  const otpResults=await Promise.all([
    post('auth/email-login',{email:creds.email,code:loginOtp.code,requestId:loginOtp.requestId,client:'Android'}),
    post('auth/email-login',{email:creds.email,code:loginOtp.code,requestId:loginOtp.requestId,client:'Android'})
  ])
  assert.deepEqual(otpResults.map(r=>r.status).sort(),[200,401])
  const otpDevice=await otpResults.find(r=>r.ok).json()
  assert.deepEqual((await (await sync({authorization:'Bearer '+otpDevice.token})).json()).items,data.items)

  // 其他邮箱完全隔离
  const otherCred=await emailCredential('other@example.test','other-pass-99')
  t.mock.method(Date,'now',()=>start+130000)
  const otherOtp=await sendOtp('other@example.test','register','web')
  const other=await (await post('auth/register',{...otherCred,code:otherOtp.code,requestId:otherOtp.requestId,client:'web'})).json()
  assert.deepEqual((await (await sync({'x-todoflow-session':other.token,'x-todoflow-space':other.space})).json()).items,[])
  assert.equal((await sync({...webHeaders,'x-todoflow-space':other.space})).status,403)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM email_accounts').get().n,2)

  // 忘记密码（验证码重置）：旧密码和旧会话失效，新密码生效并保留清单
  t.mock.method(Date,'now',()=>start+195000)
  const resetOtp=await sendOtp(email,'reset','Windows')
  assert.equal(resetOtp.status,200)
  assert.match(resetOtp.subject,/重置密码/)
  const nextCred=await emailCredential(email,'new-secure-pass-88')
  const resetRes=await post('auth/email-reset',{...nextCred,code:resetOtp.code,requestId:resetOtp.requestId,client:'Windows'})
  assert.equal(resetRes.status,200)
  const freshWin=await resetRes.json()
  assert.equal((await sync(webHeaders)).status,401)
  assert.equal((await sync({authorization:'Bearer '+otpDevice.token})).status,401)
  assert.equal((await post('auth/login',{...creds,client:'Mac'})).status,401)
  assert.equal((await post('auth/login',{...nextCred,client:'Mac'})).status,200)
  assert.deepEqual((await (await sync({authorization:'Bearer '+freshWin.token})).json()).items,data.items)
})
test('邮箱验证码开关、失败清理、频率与尝试次数、用途隔离及旧路由下线',async t=>{
  const {post,sendOtp,fetch,env,db}=isolated(t)
  for(const path of ['/v1/config','/v1/auth/config']){
    const cfg=await (await fetch(path)).json()
    assert.deepEqual(cfg,{emailAuth:true,mailCode:true,firebase:null})
  }
  assert.equal((await (await fetch('/v1/config?admin=1')).json()).firebase.projectId,'fixture-app')

  for(const route of ['auth/firebase','auth/android-login','auth/android-redeem','auth/redeem','auth/mail-send','auth/mail-verify']){
    assert.equal((await post(route,{})).status,404,route)
  }

  assert.equal((await post('auth/email-send',{email:'a@example.com',purpose:'register',client:'web'},{origin:'https://test.invalid'})).status,403)
  assert.equal((await post('auth/email-send',{email:'invalid',purpose:'register',client:'web'})).status,400)
  assert.equal((await sendOtp('fail@example.com','register','web')).status,503)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM login_mail_codes').get().n,0)

  const otp=await sendOtp('retry@example.com','register','web')
  assert.equal(otp.status,200)
  assert.equal((await sendOtp('RETRY@example.com','register','web')).status,429)
  const bad=otp.code==='123456'?'123457':'123456'
  const cred=await emailCredential('retry@example.com','pass-123456')
  for(let i=0;i<5;i++){
    assert.equal((await post('auth/register',{...cred,code:bad,requestId:otp.requestId,client:'web'})).status,401)
  }
  assert.equal((await post('auth/register',{...cred,code:otp.code,requestId:otp.requestId,client:'web'})).status,401)

  const start=Date.now()
  t.mock.method(Date,'now',()=>start+61000)
  const expiring=await sendOtp('expire@example.com','register','web')
  t.mock.method(Date,'now',()=>start+362000)
  assert.equal((await post('auth/register',{...await emailCredential('expire@example.com','pass-123456'),code:expiring.code,requestId:expiring.requestId,client:'web'})).status,401)

  delete env.RESEND_API_KEY
  assert.equal((await (await fetch('/v1/config')).json()).mailCode,false)
  assert.equal((await post('auth/email-send',{email:'x@example.com',purpose:'register',client:'web'})).status,503)
  assert.equal((await post('auth/email-login',{email:'x@example.com',code:'123456',requestId:crypto.randomUUID(),client:'web'})).status,503)
})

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

test('Gmail SMTP（隐式 TLS 465）支持多行 EHLO、中文 Base64、应用密码去空格与拒绝注入',async()=>{
 const baseEnv={LOGIN_MAIL_ENABLED:'true',LOGIN_MAIL_KEY:'k'.repeat(32),SMTP_USER:'owner@gmail.com',SMTP_PASS:'abcd efgh ijkl mnop'}
 assert.equal(smtpReady(baseEnv),true)
 assert.equal(mailReady(baseEnv),true)
 assert.equal(smtpReady({...baseEnv,SMTP_PORT:'25'}),false)
 assert.equal(smtpReady({...baseEnv,SMTP_HOST:'evil.example/bad'}),false)

 function fakeSocket(authOk=true){
  const sent=[],enc=new TextEncoder(),dec=new TextDecoder()
  let ctl
  const replies=[
    '220 smtp.gmail.com ESMTP ready\r\n',
    '250-smtp.gmail.com at your service\r\n250-SIZE 35882577\r\n250 AUTH LOGIN\r\n',
    '334 VXNlcm5hbWU6\r\n',
    '334 UGFzc3dvcmQ6\r\n',
    authOk?'235 2.7.0 Accepted\r\n':'535-5.7.8 Bad credentials\r\n535 5.7.8 Failed\r\n',
    '250 2.1.0 OK\r\n',
    '250 2.1.5 OK\r\n',
    '354 Go ahead\r\n',
    '250 2.0.0 OK queued\r\n'
  ]
  const readable=new ReadableStream({start(c){ctl=c;c.enqueue(enc.encode(replies.shift()))}})
  const writable=new WritableStream({write(chunk){
    const text=dec.decode(chunk)
    sent.push(text)
    if(replies.length)ctl.enqueue(enc.encode(replies.shift()))
  }})
  return {sent,closed:false,connect(addr,opts){
    assert.deepEqual(addr,{hostname:'smtp.gmail.com',port:465})
    assert.deepEqual(opts,{secureTransport:'on'})
    return {readable,writable,close(){this.closed=true}}
  }}
 }

 const ok=fakeSocket(true)
 await sendSmtp(baseEnv,'user@qq.com',{subject:'ToDoFlow 注册验证码',text:c=>'验证码：'+c},'123456','req-1',ok.connect)
 assert.ok(ok.sent.includes(btoa('owner@gmail.com')+'\r\n'))
 assert.ok(ok.sent.includes(btoa('abcdefghijklmnop')+'\r\n'))
 assert.ok(ok.sent.some(s=>s.includes('RCPT TO:<user@qq.com>')))
 assert.ok(ok.sent.some(s=>s.includes('Subject: =?UTF-8?B?')))

 const bad=fakeSocket(false)
 await assert.rejects(sendSmtp(baseEnv,'user@qq.com',{subject:'t',text:c=>c},'123456','req-2',bad.connect),/SMTP rejected/)
 await assert.rejects(sendSmtp(baseEnv,'bad\r\nRCPT TO:<x@y.z>',{subject:'t',text:c=>c},'123456','req-3',ok.connect),/Invalid mail address/)
})

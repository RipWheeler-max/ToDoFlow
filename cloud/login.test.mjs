import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {registerHooks} from 'node:module'
import {setImmediate as settle} from 'node:timers/promises'

// Run the actual login handlers. The provider, transport and DOM are local doubles.
async function page(t,{mail=true,admin=false,allow=true,offline=false,web=false}={}){
 const nodes={},posts=[],requests=[],challenge=admin||web?'':'a'.repeat(64)
 const provider={verified:false,registrations:[],logins:[],deliveries:[],resets:[],signOuts:0}
 const session=new Map(),destinations=[]
 const html=readFileSync(new URL('login.html',import.meta.url),'utf8')
 for(const [tag,id] of html.matchAll(/<[^>]*\bid="([^"]+)"[^>]*>/g)){
  nodes[id]={value:'',disabled:false,hidden:tag.includes(' hidden'),textContent:'',
   setAttribute(k,v){this[k]=v},focus(){},reportValidity(){return !!this.value}}
 }
 const set=(key,value)=>{
   const before=Object.getOwnPropertyDescriptor(globalThis,key)
   Object.defineProperty(globalThis,key,{value,configurable:true})
   t.after(()=>before?Object.defineProperty(globalThis,key,before):delete globalThis[key])
 }
 set('__provider',provider)
 set('sessionStorage',{setItem:(k,v)=>session.set(k,v)})
 set('location',{search:admin?'?admin':'',hash:challenge?'#pair='+challenge:'',replace:value=>destinations.push(value)})
 set('document',{getElementById:id=>nodes[id]})
 set('history',{replaceState(){}})
 set('confirm',()=>allow)
 set('fetch',async (url,options)=>{
  if(url==='/v1/config')return Response.json({firebase:{},mailCode:mail})
  posts.push({url,data:JSON.parse(options.body)})
  if(url.endsWith('/mail-send')){
    requests.push(crypto.randomUUID())
    return Response.json({requestId:requests.at(-1)})
  }
  if(web)return Response.json({space:'b'.repeat(64),token:'tfw_'+'c'.repeat(64)})
  return Response.json({approved:true})
 })
 const hooks=registerHooks({resolve(spec,context,next){
  // Mirror cloud/prepare.mjs, which serves the client helper as /email.mjs.
  if(spec==='./email.mjs')return {url:new URL('../client/src/email.mjs',import.meta.url).href,shortCircuit:true}
  if(!spec.startsWith('https://www.gstatic.com/'))return next(spec,context)
  if(offline)throw Error('SDK offline')
  const stub=`
    export function initializeApp(){}
    export function getAuth(){return {}}
    export async function setPersistence(){}
    export async function signOut(){globalThis.__provider.signOuts++}
    export class GoogleAuthProvider{}
    export async function signInWithPopup(){return {user:{emailVerified:true,getIdToken:async()=>'test'}}}
    function account(email){
      const state=globalThis.__provider
      return {user:{email,emailVerified:state.verified,
        async reload(){this.emailVerified=state.verified},
        async getIdToken(refresh){
          if(!this.emailVerified||!refresh)throw Error('wrong session')
          return 'verified-test'
        }}}
    }
    export async function createUserWithEmailAndPassword(auth,email,pw){
      const state=globalThis.__provider
      if(state.duplicate)throw Object.assign(Error(),{code:'auth/email-already-in-use'})
      state.registrations.push(email)
      return account(email)
    }
    export async function signInWithEmailAndPassword(auth,email,pw){
      globalThis.__provider.logins.push(email)
      return account(email)
    }
    export async function sendEmailVerification(user){
      if(globalThis.__provider.deliveryError)throw Object.assign(Error(),{code:'auth/network-request-failed'})
      globalThis.__provider.deliveries.push(user.email)
    }
    export async function sendPasswordResetEmail(auth,email){
      globalThis.__provider.resets.push(email)
    }
  `
  return {url:'data:text/javascript,'+encodeURIComponent(stub),shortCircuit:true}
 }})
 t.after(()=>hooks.deregister())
 t.mock.timers.enable({apis:['Date','setInterval','setTimeout'],now:Date.now()})
 await import('./login.js?case='+crypto.randomUUID())
 await settle()
 const submit=async(password='example-test',again=password)=>{
  nodes.password.value=password;nodes.again.value=again
  nodes.emailLogin.onsubmit({preventDefault(){}})
  await settle()
 }
 return {nodes,posts,challenge,requests,provider,submit,session,destinations}
}
test('邮件登录校验收件地址，重发使用新请求，返回应用前只提交最新验证码',async t=>{
 const {nodes,posts,challenge,requests}=await page(t)
 assert.equal(nodes.mailField.hidden,false)
 assert.equal(nodes.passField.hidden,true)
 nodes.email.value='tester@example.com'
 await nodes.sendCode.onclick()
 assert.equal(nodes.sendCode.disabled,true)
 await nodes.sendCode.onclick()
 assert.equal(posts.length,1)
 t.mock.timers.tick(61000)
 await nodes.sendCode.onclick()
 assert.equal(posts.length,2)
 assert.equal(posts[1].url,'/v1/auth/mail-send')
 nodes.mailPin.value='005671'
 nodes.emailLogin.onsubmit({preventDefault(){}})
 await settle()
 assert.equal(posts.length,3)
 assert.equal(posts[2].url,'/v1/auth/mail-verify')
 assert.equal(posts[2].data.requestId,requests[1])
 assert.equal(posts[2].data.code,'005671')
 assert.equal(posts[2].data.challenge,challenge)
 assert.equal(nodes.mailPin.value,'')
 assert.equal(nodes.emailLogin.hidden,true)
 assert.equal(nodes.google.hidden,true)
 assert.match(nodes.info.textContent,/切回/)
})
test('未启用验证码保留 Google 和密码方式，取消授权不绑定设备',async t=>{
 const {nodes,posts}=await page(t,{mail:false,allow:false})
 assert.equal(nodes.mailField.hidden,true)
 assert.equal(nodes.mailMode.hidden,true)
 assert.equal(nodes.passField.hidden,false)
 assert.equal(nodes.google.hidden,false)
 await nodes.google.onclick()
 assert.equal(posts.length,0)
 assert.equal(nodes.google.disabled,false)
})
test('Google 登录沿用当前设备挑战，邮箱登录不占用管理员入口',async t=>{
 const {nodes,posts,challenge}=await page(t)
 nodes.mailMode.onclick()
 assert.equal(nodes.mailField.hidden,true)
 assert.equal(nodes.password.required,true)
 nodes.mailMode.onclick()
 assert.equal(nodes.password.required,false)
 await nodes.google.onclick()
 assert.deepEqual(posts,[{url:'/v1/auth/firebase',data:{token:'test',challenge}}])
 assert.equal(nodes.emailLogin.hidden,true)
})
test('管理员保留邮件链接和 Google 入口，不能使用普通邮箱验证码',async t=>{
 const {nodes}=await page(t,{admin:true})
 assert.equal(nodes.ownerLogin.hidden,false)
 assert.equal(nodes.google.hidden,false)
 assert.equal(nodes.emailLogin.hidden,true)
 assert.equal(nodes.mailMode.hidden,true)
})
test('浏览器未加载 Google 脚本仍可使用邮件码，修改地址使旧请求失效',async t=>{
 const {nodes,posts}=await page(t,{offline:true})
 assert.equal(nodes.emailLogin.hidden,false)
 assert.equal(nodes.google.hidden,true)
 nodes.email.value='first@example.com'
 await nodes.sendCode.onclick()
 nodes.email.value='second@example.com'
 nodes.email.oninput()
 nodes.emailLogin.onsubmit({preventDefault(){}})
 await settle()
 assert.equal(posts.length,1)
 assert.equal(nodes.mailPin.required,false)
})
for(const email of ['test@qq.com','example@163.com','example@outlook.com','test+flow@gmail.com','it@team.example.org']){
 test('邮箱注册、验证后继续登录，沿用应用请求 · '+email,async t=>{
  const {nodes,provider,submit,posts,challenge}=await page(t,{mail:email.includes('gmail')})
  assert.equal(nodes.emailTabs.hidden,false)
  nodes.change.onclick()
  assert.equal(nodes.emailHint.hidden,false)
  assert.equal(nodes.change['aria-pressed'],'true')
  assert.equal(nodes.again.required,true)
  nodes.email.value=' '+email+' '
  await submit()
  assert.deepEqual(provider.registrations,[email])
  assert.deepEqual(provider.deliveries,[email])
  assert.equal(provider.signOuts,0)
  assert.equal(nodes.verification.hidden,false)
  assert.equal(nodes.password.value,'')
  assert.equal(nodes.again.value,'')
  assert.equal(nodes.sentTo.textContent,email)
  assert.equal(nodes.resend.disabled,true)
  await nodes.verified.onclick()
  assert.match(nodes.error.textContent,/暂未确认/)
  assert.equal(posts.length,0)
  t.mock.timers.tick(61000)
  await nodes.resend.onclick()
  assert.equal(provider.deliveries.length,2)
  provider.verified=true
  await nodes.verified.onclick()
  assert.deepEqual(posts,[{url:'/v1/auth/firebase',data:{token:'verified-test',challenge}}])
  assert.equal(nodes.verification.hidden,true)
  assert.equal(nodes.sentTo.textContent,'')
  assert.equal(provider.signOuts,1)
  assert.equal(nodes.heading.textContent,'登录成功')
 })
}
test('登录失败不创建账号，返回登录后可重置密码和使用原邮箱登录',async t=>{
 const {nodes,provider,posts,submit}=await page(t,{mail:false})
 nodes.email.value='owner@example.org'
 nodes.change.onclick()
 await submit('12345')
 assert.match(nodes.error.textContent,/至少 6 位/)
 await submit('123456','654321')
 assert.match(nodes.error.textContent,/不一致/)
 assert.equal(provider.registrations.length,0)
 provider.duplicate=true
 await submit()
 assert.match(nodes.error.textContent,/原来的 Google/)
 nodes.loginTab.onclick()
 assert.equal(nodes.reset.hidden,false)
 await nodes.reset.onclick()
 assert.deepEqual(provider.resets,['owner@example.org'])
 provider.verified=true
 await submit()
 assert.deepEqual(provider.logins,['owner@example.org'])
 assert.equal(posts.length,1)
})
test('验证邮件未投递时可以重发，取消后不授权设备',async t=>{
 const {nodes,provider,posts,submit}=await page(t)
 nodes.email.value='user@example.org';nodes.change.onclick()
 provider.deliveryError=true
 await submit()
 assert.match(nodes.error.textContent,/网络/)
 assert.equal(nodes.verification.hidden,false)
 provider.deliveryError=false
 await nodes.resend.onclick()
 assert.equal(provider.deliveries.length,1)
 await nodes.backLogin.onclick()
 assert.equal(nodes.verification.hidden,true)
 assert.equal(provider.signOuts,1)
 assert.equal(nodes.emailLogin.hidden,false)
 assert.equal(posts.length,0)
})
test('未验证的账号不能签发会话，等待超时会清理临时身份',async t=>{
 const {nodes,provider,posts,submit}=await page(t,{mail:false})
 nodes.email.value='user@example.org'
 await submit()
 assert.equal(nodes.verification.hidden,false)
 assert.equal(provider.deliveries.length,0)
 t.mock.timers.tick(300001)
 await settle()
 assert.equal(nodes.verification.hidden,true)
 assert.equal(nodes.emailLogin.hidden,false)
 assert.equal(provider.signOuts,1)
 assert.equal(posts.length,0)
})
test('单独访问网页时邮箱登录进入云清单，不创建客户端授权',async t=>{
 const {nodes,provider,posts,submit,destinations,session}=await page(t,{mail:false,web:true})
 nodes.email.value='user@example.org'
 provider.verified=true
 await submit()
 assert.deepEqual(posts[0].data,{token:'verified-test'})
 assert.deepEqual(destinations,['/app'])
 assert.equal(session.get('tf.email.space'),'b'.repeat(64))
 assert.equal(nodes.verification.hidden,true)
})

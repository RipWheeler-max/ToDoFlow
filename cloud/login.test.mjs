import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {registerHooks} from 'node:module'
import {setImmediate as settle, setTimeout as delay} from 'node:timers/promises'

async function waitFor(predicate,timeoutMs=4000){
 const deadline=Date.now()+timeoutMs
 while(!predicate()){
  if(Date.now()>deadline)throw Error('Timed out waiting for async login action')
  await delay(15)
 }
}
async function page(t,{mail=true,admin=false,timers=true}={}){
 const nodes={},posts=[],requests=[]
 const session=new Map(),local=new Map(),destinations=[]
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
 set('sessionStorage',{
   getItem:k=>session.get(k)??null,
   setItem:(k,v)=>session.set(k,v),
   removeItem:k=>session.delete(k)
 })
 set('localStorage',{
   getItem:k=>local.get(k)??null,
   setItem:(k,v)=>local.set(k,v),
   removeItem:k=>local.delete(k)
 })
 set('location',{search:admin?'?admin':'',hash:'',replace:value=>destinations.push(value)})
 set('document',{getElementById:id=>nodes[id]})
 set('history',{replaceState(){}})
 set('fetch',async (url,options)=>{
  if(url==='/v1/config'||url==='/v1/config?admin=1')return Response.json({emailAuth:true,mailCode:mail,firebase:admin?{}:null})
  const data=JSON.parse(options.body)
  posts.push({url,data})
  if(url.endsWith('/email-send')){
    const requestId=crypto.randomUUID()
    requests.push({requestId,...data})
    return Response.json({requestId,expiresIn:300})
  }
  return Response.json({space:'b'.repeat(64),token:'tfw_'+'c'.repeat(64),hint:'test+flow@gmail.com'})
 })
 const hooks=registerHooks({resolve(spec,context,next){
  if(spec==='./email.mjs')return {url:new URL('../client/src/email.mjs',import.meta.url).href,shortCircuit:true}
  if(!spec.startsWith('https://www.gstatic.com/'))return next(spec,context)
  const stub=`
    export function initializeApp(){}
    export function getAuth(){return {}}
    export async function setPersistence(){}
    export async function signOut(){}
    export class GoogleAuthProvider{}
    export async function signInWithPopup(){return {user:{emailVerified:true,getIdToken:async()=>'test'}}}
  `
  return {url:'data:text/javascript,'+encodeURIComponent(stub),shortCircuit:true}
 }})
 t.after(()=>hooks.deregister())
 if(timers)t.mock.timers.enable({apis:['Date','setInterval','setTimeout'],now:Date.now()})
 await import('./login.js?case='+crypto.randomUUID())
 await settle()
 return {nodes,posts,requests,session,local,destinations}
}

test('网页注册需设置密码并校验 6 位验证码，成功后直接进入清单',async t=>{
 const {nodes,posts,requests,local,destinations}=await page(t,{timers:false})
 assert.equal(nodes.emailTabs.hidden,false)
 assert.equal(nodes.google.hidden,true)
 nodes.registerTab.onclick()
 assert.equal(nodes.methodTabs.hidden,true)
 assert.equal(nodes.confirm.hidden,false)
 assert.equal(nodes.mailField.hidden,false)
 nodes.email.value='Test+Flow@gmail.com'
 nodes.password.value='secret-123'
 nodes.again.value='mismatch'
 nodes.emailLogin.onsubmit({preventDefault(){}})
 assert.match(nodes.error.textContent,/不一致/)
 assert.equal(posts.length,0)
 nodes.again.value='secret-123'
 await nodes.sendCode.onclick()
 assert.equal(posts[0].url,'/v1/auth/email-send')
 assert.equal(posts[0].data.purpose,'register')
 assert.equal(nodes.sendCode.disabled,true)
 nodes.mailPin.value='123456'
 nodes.emailLogin.onsubmit({preventDefault(){}})
 await waitFor(()=>destinations.length>0)
 assert.equal(posts[1].url,'/v1/auth/register')
 assert.equal(posts[1].data.email,'test+flow@gmail.com')
 assert.match(posts[1].data.proof,/^[a-f0-9]{64}$/)
 assert.equal(posts[1].data.code,'123456')
 assert.equal(posts[1].data.requestId,requests[0].requestId)
 assert.equal(posts[1].data.client,'web')
 assert.equal(local.get('tf.email.space'),'b'.repeat(64))
 assert.equal(local.get('tf.email.hint'),'test+flow@gmail.com')
 assert.match(local.get('tf.email.session'),/^tfw_/)
 assert.deepEqual(destinations,['/app'])
})

test('登录页可在密码登录与验证码登录间自由切换，改邮箱使旧验证码失效',async t=>{
 const {nodes,posts,requests,destinations}=await page(t,{timers:false})
 assert.equal(nodes.passField.hidden,false)
 assert.equal(nodes.mailField.hidden,true)
 nodes.codeMethod.onclick()
 assert.equal(nodes.passField.hidden,true)
 assert.equal(nodes.mailField.hidden,false)
 nodes.email.value='first@example.com'
 await nodes.sendCode.onclick()
 assert.equal(posts[0].data.purpose,'login')
 assert.equal(nodes.sendCode.disabled,true)
 nodes.email.value='second@qq.com'
 nodes.email.oninput()
 assert.equal(nodes.sendCode.disabled,false)
 await nodes.sendCode.onclick()
 assert.equal(posts[1].data.email,'second@qq.com')
 nodes.mailPin.value='004321'
 nodes.emailLogin.onsubmit({preventDefault(){}})
 await waitFor(()=>destinations.length>0)
 assert.equal(posts[2].url,'/v1/auth/email-login')
 assert.equal(posts[2].data.requestId,requests[1].requestId)
 assert.equal(posts[2].data.code,'004321')
 assert.deepEqual(destinations,['/app'])
})

test('密码登录走统一接口',async t=>{
 const {nodes,posts,destinations}=await page(t,{timers:false})
 nodes.email.value='user@163.com'
 nodes.password.value='old-pass-123'
 nodes.emailLogin.onsubmit({preventDefault(){}})
 await waitFor(()=>destinations.length>0)
 assert.equal(posts[0].url,'/v1/auth/login')
 assert.equal(posts[0].data.email,'user@163.com')
 assert.match(posts[0].data.proof,/^[a-f0-9]{64}$/)
 assert.deepEqual(destinations,['/app'])
})

test('忘记密码重置流程走统一接口',async t=>{
 const r=await page(t,{timers:false})
 r.nodes.reset.onclick()
 assert.equal(r.nodes.emailTabs.hidden,true)
 assert.equal(r.nodes.confirm.hidden,false)
 assert.equal(r.nodes.mailField.hidden,false)
 r.nodes.email.value='user@163.com'
 await r.nodes.sendCode.onclick()
 assert.equal(r.posts[0].data.purpose,'reset')
 r.nodes.password.value='new-pass-456'
 r.nodes.again.value='new-pass-456'
 r.nodes.mailPin.value='654321'
 r.nodes.emailLogin.onsubmit({preventDefault(){}})
 await waitFor(()=>r.destinations.length>0)
 assert.equal(r.posts[1].url,'/v1/auth/email-reset')
 assert.equal(r.posts[1].data.code,'654321')
 assert.deepEqual(r.destinations,['/app'])
})

test('未启用发信服务时禁用验证码按钮并提示',async t=>{
 const off=await page(t,{mail:false,timers:false})
 off.nodes.registerTab.onclick()
 assert.equal(off.nodes.sendCode.disabled,true)
 assert.match(off.nodes.notice.textContent,/尚未启用/)
})

test('管理员入口保持独立并仅在 ?admin 下显示',async t=>{
 const adm=await page(t,{admin:true,timers:false})
 assert.equal(adm.nodes.ownerLogin.hidden,false)
 assert.equal(adm.nodes.google.hidden,false)
 assert.equal(adm.nodes.emailLogin.hidden,true)
})

test('网页已保存有效会话时打开登录页自动进入清单',async t=>{
 const nodes={},destinations=[]
 const local=new Map([['tf.email.session','tfw_'+'d'.repeat(64)],['tf.email.space','e'.repeat(64)]])
 const session=new Map()
 const set=(key,value)=>{
   const before=Object.getOwnPropertyDescriptor(globalThis,key)
   Object.defineProperty(globalThis,key,{value,configurable:true})
   t.after(()=>before?Object.defineProperty(globalThis,key,before):delete globalThis[key])
 }
 set('sessionStorage',{getItem:k=>session.get(k)??null,setItem:(k,v)=>session.set(k,v),removeItem:k=>session.delete(k)})
 set('localStorage',{getItem:k=>local.get(k)??null,setItem:(k,v)=>local.set(k,v),removeItem:k=>local.delete(k)})
 set('location',{search:'',hash:'',replace:value=>destinations.push(value)})
 set('document',{getElementById:id=>(nodes[id]||={value:'',disabled:false,hidden:true,textContent:'',setAttribute(){},focus(){}})})
 set('history',{replaceState(){}})
 set('fetch',async()=>assert.fail('should not fetch config when redirecting'))
 const hooks=registerHooks({resolve(spec,context,next){
  if(spec==='./email.mjs')return {url:new URL('../client/src/email.mjs',import.meta.url).href,shortCircuit:true}
  return next(spec,context)
 }})
 t.after(()=>hooks.deregister())
 await import('./login.js?case='+crypto.randomUUID())
 await settle()
 assert.deepEqual(destinations,['/app'])
})

import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {registerHooks} from 'node:module'
import {setImmediate as settle} from 'node:timers/promises'

// Run the actual login handlers. The provider, transport and DOM are local doubles.
async function page(t,{mail=true,admin=false,allow=true,offline=false}={}){
 const nodes={},posts=[],requests=[],challenge=admin?'':'a'.repeat(64)
 const html=readFileSync(new URL('login.html',import.meta.url),'utf8')
 for(const [tag,id] of html.matchAll(/<[^>]*\bid="([^"]+)"[^>]*>/g)){
  nodes[id]={value:'',disabled:false,hidden:tag.includes(' hidden'),textContent:'',
   focus(){},reportValidity(){return !!this.value}}
 }
 const set=(key,value)=>{
   const before=Object.getOwnPropertyDescriptor(globalThis,key)
   Object.defineProperty(globalThis,key,{value,configurable:true})
   t.after(()=>before?Object.defineProperty(globalThis,key,before):delete globalThis[key])
 }
 set('location',{search:admin?'?admin':'',hash:challenge?'#pair='+challenge:''})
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
  return Response.json({approved:true})
 })
 const hooks=registerHooks({resolve(spec,context,next){
  // Mirror cloud/prepare.mjs, which serves the client helper as /email.mjs.
  if(spec==='./email.mjs')return {url:new URL('../client/src/email.mjs',import.meta.url).href,shortCircuit:true}
  if(!spec.startsWith('https://www.gstatic.com/'))return next(spec,context)
  if(offline)throw Error('SDK offline')
  const stub="export function initializeApp(){};export function getAuth(){return {}};export async function setPersistence(){};export async function signOut(){};export class GoogleAuthProvider{};export async function signInWithPopup(){return {user:{emailVerified:true,getIdToken:async()=>'test'}}}"
  return {url:'data:text/javascript,'+encodeURIComponent(stub),shortCircuit:true}
 }})
 t.after(()=>hooks.deregister())
 t.mock.timers.enable({apis:['Date','setInterval'],now:Date.now()})
 await import('./login.js?case='+crypto.randomUUID())
 await settle()
 return {nodes,posts,challenge,requests}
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
test('服务器启用邮件登录时，管理入口仍只展示 Google',async t=>{
 const {nodes}=await page(t,{admin:true})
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

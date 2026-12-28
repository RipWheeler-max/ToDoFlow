import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

// Run the actual form handlers against a private DOM and Firebase fixture.
const script=readFileSync(new URL('login.js',import.meta.url),'utf8')
 .replace("import {emailCredential} from './email.mjs'","")
 .replaceAll("await import('https://www.gstatic.com/","await fixture('https://www.gstatic.com/")
const challenge='c'.repeat(64),ticket='b'.repeat(64)
async function page(path){
 const url=new URL(path,'https://cloud.test')
 const fields={},calls=[],prompts=[],navigation=[]
 const getElementById=id=>fields[id]??={hidden:true,value:'',textContent:'',disabled:false,setAttribute(k,v){this[k]=v}}
 for(const [,id] of readFileSync(new URL('login.html',import.meta.url),'utf8').matchAll(/ id="([^"]+)"/g))getElementById(id)
 const user={emailVerified:true,getIdToken:async()=> 'test-session'}
 const provider={initializeApp(){},getAuth:()=>({}),setPersistence:async()=>{},signOut:async()=>{},
   GoogleAuthProvider:class {},signInWithPopup:async()=>({user}),signInWithEmailAndPassword:async()=>({user})}
 const context={URLSearchParams,AbortSignal,clearInterval,clearTimeout,document:{getElementById},fixture:async()=>provider,
   location:{pathname:url.pathname,hash:url.hash,search:url.search,host:url.host,origin:url.origin,
     replace:value=>navigation.push(value)},
   history:{replaceState(){}},confirm:text=>{prompts.push(text);return true},
   fetch:async(path,options)=>{
     if(path==='/v1/config')return Response.json({firebase:{}})
     calls.push({path,body:JSON.parse(options.body)})
     return Response.json(path.endsWith('/android-login')?{ticket}:{approved:true})
   }}
 await runInNewContext(script,context)
 return {fields,calls,prompts,navigation}
}
for(const kind of ['Google','邮箱'])test('Android '+kind+' 登录后只把一次性票据交还原应用',async()=>{
 const {fields,calls,prompts,navigation}=await page('/android/login#android='+challenge)
 assert.equal(fields.google.hidden,false)
 assert.doesNotMatch(fields.info.textContent,/核对码/)
 if(kind==='Google')await fields.google.onclick()
 else{
   fields.password.value='fixture-only';fields.email.value='android@example.test'
   fields.emailLogin.onsubmit({preventDefault(){}})
   await new Promise(resolve=>setImmediate(resolve))
 }
 assert.deepEqual(prompts,[])
 assert.deepEqual(calls,[{path:'/v1/auth/android-login',body:{token:'test-session',challenge}}])
 assert.deepEqual(navigation,['/android/return#'+ticket])
 assert.equal(fields.openApp.hidden,false)
 const fallback=await page(navigation[0])
 assert.equal(fallback.fields.openApp.href,'intent://cloud.test/android/return#Intent;scheme=https;package=local.todoflow.next;S.ticket='+ticket+';end')
 assert.equal(fallback.calls.length,0)
})
test('无效手机链接不启用登录，旧设备配对保留核对',async()=>{
 for(const path of ['/android/login','/android/login?admin#android='+challenge,'/android/return#bad']){
   const {fields,calls}=await page(path)
   assert.equal(fields.google.hidden,true)
   assert.ok(!fields.openApp||fields.openApp.hidden)
   assert.deepEqual(calls,[])
 }
 const {fields,calls,prompts}=await page('/#pair='+challenge)
 assert.match(fields.info.textContent,/核对码 CCCCCC/)
 await fields.google.onclick()
 assert.equal(prompts.length,1)
 assert.equal(calls[0].path,'/v1/auth/firebase')
})

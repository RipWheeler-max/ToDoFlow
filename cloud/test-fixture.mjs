// Use local, deterministic provider responses. No real external identity or network access.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import worker from './worker.mjs'
import {emailCredential} from '../client/src/email.mjs'
const host='https://cloud.test'

function item(title,parent=null){
  return {id:crypto.randomUUID(),title,parent,done:false,paused:false,rank:0,color:1,deadline:null,note:'',symbol:null,character:null,deleted:null}
}
const change=(base,items)=>({base,items,op:crypto.randomUUID()})

function isolated(t,provider){
 const db=new DatabaseSync(':memory:')
 db.exec(readFileSync(new URL('drizzle/0000_cloud.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('drizzle/0001_devices.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('drizzle/0002_email.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('drizzle/0003_insights.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('drizzle/0004_owner.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('drizzle/0005_android.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('drizzle/0006_mail_codes.sql',import.meta.url),'utf8'))
 t.after(()=>db.close())
 const env={
   DB:{batch:async queries=>Promise.all(queries.map(q=>q.run())),prepare(sql){const stmt=db.prepare(sql)
     return {bind(...args){return {first:async()=>stmt.get(...args),all:async()=>({results:stmt.all(...args)}),run:async()=>({meta:stmt.run(...args)})}}}
   }},
   FIREBASE_PROJECT:'fixture-app',FIREBASE_KEY:'fixture',FIREBASE_APP:'test',OWNER_UID:'owner',
   LOGIN_MAIL_ENABLED:'true',LOGIN_MAIL_KEY:crypto.randomUUID(),RESEND_API_KEY:'test-only',
   LOGIN_MAIL_FROM:'login@example.com'
 }
 const fetch=(path,init={})=>worker.fetch(new Request(host+path,init),env)
 const issued=new Map(),now=Math.floor(Date.now()/1000)
 const token=(sub,patch={},user={})=>{
   const claims={sub,iss:'https://securetoken.google.com/fixture-app',aud:'fixture-app',exp:now+3600,
      auth_time:now,iat:now,email_verified:true,firebase:{sign_in_provider:'google.com'},...patch}
   const value='fixture.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.'+crypto.randomUUID()
   issued.set(value,{localId:sub,emailVerified:true,...user})
   return value
 }
 const mail={sent:[],codes:new Map(),otp:[]}
 t.mock.method(globalThis,'fetch',async(url,request)=>{
   if(provider&&!url.includes('accounts:lookup'))return provider(url,request,token)
   if(url==='https://api.resend.com/emails'){
     assert.equal(request.redirect,'error')
     const data=JSON.parse(request.body)
     if(data.to[0]==='fail@example.com')return new Response(null,{status:500})
     const code=data.text.match(/\b\d{6}\b/)[0]
     mail.otp.push({to:data.to[0],subject:data.subject,code,text:data.text})
     return Response.json({id:'msg-'+mail.otp.length})
   }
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
 const post=(route,body,headers={})=>fetch('/v1/'+route,{method:'POST',body:JSON.stringify(body),headers:{'content-type':'application/json',...headers}})
 const sendOtp=async(email,purpose='register',client='web',headers={})=>{
   const res=await post('auth/email-send',{email,purpose,client},headers)
   const body=await res.json()
   if(!res.ok)return {status:res.status,body}
   const sent=mail.otp.at(-1)
   assert.equal(sent.to,email.trim().toLowerCase())
   return {status:res.status,body,requestId:body.requestId,code:sent.code,subject:sent.subject}
 }
 const web=async(user,password='fixture-pass-123')=>{
   const email=user.includes('@')?user.trim().toLowerCase():user+'@example.test'
   const cred=await emailCredential(email,password)
   let res=await post('auth/login',{...cred,client:'web'})
   if(res.status===401){
     const otp=await sendOtp(email,'register','web')
     assert.equal(otp.status,200)
     res=await post('auth/register',{...cred,code:otp.code,requestId:otp.requestId,client:'web'})
   }
   assert.equal(res.status,200)
   const {token:session,space}=await res.json()
   return {'x-todoflow-session':session,'x-todoflow-space':space,'content-type':'application/json'}
 }
 const browser=async user=>{
   const headers=await web(user)
   const page=await fetch('/app')
   assert.equal(page.status,200)
   const html=await page.text()
   return {
     html,space:headers['x-todoflow-space'],headers,
     devices:data=>fetch('/v1/devices',{headers,method:data?'POST':'GET',body:data?JSON.stringify(data):undefined}),
     clear:rev=>fetch('/v1/clear',{method:'DELETE',headers:{...headers,'x-confirm-clear':'clear-my-workspace','x-todoflow-revision':String(rev)}}),
     async get(revision){
       const h={...headers}
       if(revision!==undefined)h['x-todoflow-revision']=String(revision)
       const r=await fetch('/v1/sync',{headers:h})
       assert.equal(r.status,200)
       return r.json()
     },
     put(data,as=headers,origin=host){
       const h=typeof as==='string'?{...headers,'x-todoflow-space':as}:as
       return fetch('/v1/sync',{method:'PUT',headers:{...h,origin},body:JSON.stringify(data)})
     }
   }
 }
 const sync=(headers,data,ctx)=>worker.fetch(new Request(host+'/v1/sync',{headers,method:data?'PUT':'GET',body:data?JSON.stringify(data):undefined}),env,ctx)
 return {post,sendOtp,token,fetch,env,db,web,browser,sync,mail}
}

export {isolated,item,change}

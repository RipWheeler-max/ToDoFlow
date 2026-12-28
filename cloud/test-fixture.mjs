// Use a local, deterministic provider response. No real Firebase identity or network access.
import assert from 'node:assert/strict'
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

export {fixture,isolated,item,change}

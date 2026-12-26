import {digest,reply,fail} from './devices.mjs'
import {issue,permit} from './email.mjs'
import {report,day} from './insights.mjs'
import {mailCode} from './mailCode.mjs'
const alphabet=/^[a-f0-9]{64}$/
export function config(env){
 const {FIREBASE_KEY:apiKey,FIREBASE_PROJECT:projectId,FIREBASE_APP:appId}=env
 if(!apiKey||!appId||!projectId||!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId))return null
 return {apiKey,projectId,appId,authDomain:projectId+'.firebaseapp.com'}
}
// Google verifies the ID token online for the configured project. Never trust a client-supplied UID.
export async function verified(env,token){
 const c=config(env)
 if(!c||typeof token!=='string'||token.length>6800||token.split('.').length!==3)return null
 const res=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+encodeURIComponent(c.apiKey),{
  method:'POST',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify({idToken:token}),signal:AbortSignal.timeout(7000)})
 if(!res.ok)return null
 const {users}=await res.json()
 const user=users?.[0]
 if(users?.length!==1||!user?.localId||user.disabled||user.emailVerified!==true)return null
 // Read claims only after the provider verifies the exact token, and bind them to the lookup result.
 let jwt
 try{jwt=JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')))}catch{return null}
 const now=Date.now()/1000
 if(typeof jwt?.sub!=='string'||jwt.sub.length>128||jwt.sub!==user.localId||jwt.iss!=='https://securetoken.google.com/'+c.projectId||jwt.aud!==c.projectId||
   !Number.isFinite(jwt.iat)||jwt.iat>now+60||!Number.isFinite(jwt.exp)||jwt.exp<=now||jwt.email_verified!==true||
   !Number.isFinite(jwt.auth_time)||jwt.auth_time>now+60||jwt.auth_time>jwt.iat||
   jwt.auth_time<Number(user.validSince||0)||jwt.firebase?.tenant||
   !['google.com','password'].includes(jwt.firebase?.sign_in_provider))return null
 return jwt
}
export async function identity(req,env,action){
 if(req.method!=='POST'||!req.headers.get('content-type')?.startsWith('application/json'))return fail(405,'method')
 if(!config(env))return fail(503,'provider_disabled')
 if(Number(req.headers.get('content-length'))>7500)return fail(413,'size')
 const raw=await req.text()
 if(raw.length>7500)return fail(413,'size')
 let b
 try{b=JSON.parse(raw)}catch{return fail(400,'json')}
 if(!b||typeof b!=='object')return fail(400,'format')
 const db=env.DB,now=Date.now()
 const network=await digest('tf:login-limit:'+day()+':'+(req.headers.get('cf-connecting-ip')||'shared'))
 if(!await permit(db,'auth:'+network,90,now,60000))return fail(429,'later')
 if(action==='redeem'){
  if(typeof b.secret!=='string'||!alphabet.test(b.secret)||!['Windows','Mac','Android'].includes(b.client))return fail(400,'format')
  const ok=await db.prepare('UPDATE device_approvals SET used=1 WHERE challenge=? AND used=0 AND expires_ms>? RETURNING owner').bind(await digest(b.secret),now).first()
  return ok?issue(db,ok.owner,b.client,now):fail(401,'not_approved')
 }
 if(b.challenge!==undefined&&(typeof b.challenge!=='string'||!alphabet.test(b.challenge)))return fail(400,'challenge')
 let token=b.token,expectedEmail
 if(action==='mail-send'||action==='mail-verify'){
  const result=await mailCode(env,action,b,network,now,new URL(req.url).origin)
  if(result instanceof Response)return result
  token=result.token;expectedEmail=result.email
 }
 const jwt=await verified(env,token)
 if(!jwt)return fail(401,'verified_login_required')
 if(expectedEmail&&(jwt.email?.toLowerCase()!==expectedEmail||jwt.firebase.sign_in_provider!=='password'))return fail(401,'verified_login_required')
 if(action==='admin'){
  if(!env.OWNER_UID||jwt.sub!==env.OWNER_UID||jwt.firebase.sign_in_provider!=='google.com'||jwt.auth_time*1000<now-15*60000)return fail(403,'owner_only')
  const ranges={}
  for(const n of [7,30,90])ranges[n]=await report(db,n,now)
  const usage=await providerUsage(env,now).catch(()=>null)
  return reply({at:new Date(now).toISOString(),ranges,usage})
 }
 if(b.challenge!==undefined&&jwt.auth_time*1000<now-300000)return fail(400,'challenge')
 const subject=await digest('tf:firebase:'+jwt.iss+':'+jwt.sub)
 const owner=(await db.prepare('INSERT INTO identity_links(subject,owner,created_ms) VALUES(?,?,?) ON CONFLICT(subject) DO UPDATE SET subject=excluded.subject RETURNING owner')
   .bind(subject,await digest(crypto.randomUUID()),now).first()).owner
 if(b.challenge){
  const added=await db.prepare('INSERT OR IGNORE INTO device_approvals(challenge,owner,expires_ms) VALUES(?,?,?)').bind(b.challenge,owner,now+180000).run()
  return added.meta.changes?reply({approved:true}):fail(409,'already_approved')
 }
 return issue(db,owner,'web',now)
}
export async function providerUsage(env,now){
 if(!env.CF_ANALYTICS_TOKEN||!env.CF_ACCOUNT)return null
 const query=`query Usage($account:string!,$start:string!,$end:string!,$date:Date!){
  viewer{accounts(filter:{accountTag:$account}){
   workersInvocationsAdaptive(limit:1,filter:{datetime_geq:$start,datetime_leq:$end}){sum{requests errors}}
   d1AnalyticsAdaptiveGroups(limit:1,filter:{date_geq:$date,date_leq:$date}){sum{rowsRead rowsWritten}}
  }}
 }`
 const res=await fetch('https://api.cloudflare.com/client/v4/graphql',{method:'POST',redirect:'error',headers:{
  Authorization:'Bearer '+env.CF_ANALYTICS_TOKEN,'content-type':'application/json'
 },body:JSON.stringify({query,variables:{account:env.CF_ACCOUNT,start:day(now)+'T00:00:00Z',end:new Date(now).toISOString(),date:day(now)}}),signal:AbortSignal.timeout(5500)})
 if(!res.ok)return null
 const result=await res.json(),a=result.data?.viewer?.accounts?.[0]
 if(!a||result.errors?.length)return null
 const w=a.workersInvocationsAdaptive?.[0]?.sum,d=a.d1AnalyticsAdaptiveGroups?.[0]?.sum
 return {requests:w?.requests??null,errors:w?.errors??null,reads:d?.rowsRead??null,writes:d?.rowsWritten??null}
}

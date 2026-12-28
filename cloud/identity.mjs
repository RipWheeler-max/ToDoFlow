import {digest,reply,fail} from './devices.mjs'
import {issue,permit} from './email.mjs'
import {report,day} from './insights.mjs'
import {mailCode} from './mailCode.mjs'
const alphabet=/^[a-f0-9]{64}$/
const isHex=v=>typeof v==='string'&&alphabet.test(v)
// The app retains the verifier. Only the browser that finished Firebase sign-in
// receives the ticket. Neither alone can redeem an Android grant.
const androidGrant=async(challenge,ticket)=>'android:'+challenge+':'+await digest(ticket)
function androidProfile(user,google){
 const clean=value=>typeof value==='string'?value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').trim():''
 const account=google&&Array.isArray(user.providerUserInfo)?user.providerUserInfo.find(p=>p?.providerId==='google.com'):null
 const photo=google?clean(account?.photoUrl||user.photoUrl):''
 const email=clean(user.email)
 const initial=Array.from(email.split('@')[0])[0]||''
 return {
   provider:google?'Google':'邮箱',
   name:google?Array.from(clean(account?.displayName||user.displayName)).slice(0,64).join(''):'',
   hint:initial&&email.includes('@')?initial+'•••@'+email.split('@').pop().slice(0,100):'',
   photo:photo.length<=1024&&/^https:\/\/lh[1-6]\.googleusercontent\.com\/[a-zA-Z0-9_./=+-]+$/.test(photo)?photo:''
 }
}
export function config(env){
 const {FIREBASE_KEY:apiKey,FIREBASE_PROJECT:projectId,FIREBASE_APP:appId}=env
 if(!apiKey||!appId||!projectId||!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId))return null
 return {apiKey,projectId,appId,authDomain:projectId+'.firebaseapp.com'}
}
// Workers before 2026-12-22 may reject redirect: 'error' at construction.
// Never forward credentials. All three upstream calls reject non-2xx responses.
// Google verifies the ID token online for the configured project. Never trust a client-supplied UID.
export async function verified(env,token){
 const c=config(env)
 if(!c||typeof token!=='string'||token.length>6800||token.split('.').length!==3)return null
 const res=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+encodeURIComponent(c.apiKey),{
  method:'POST',redirect:'manual',headers:{'content-type':'application/json'},body:JSON.stringify({idToken:token}),signal:AbortSignal.timeout(7000)})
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
 return {...jwt,androidProfile:androidProfile(user,jwt.firebase.sign_in_provider==='google.com')}
}
const emailName=value=>typeof value==='string'?value.trim().toLowerCase():''
const ownerDigest=(env,uid)=>digest('tf:owner:v1:'+env.FIREBASE_PROJECT+':'+uid)
async function mailRequest(env,method,body){
 return fetch('https://identitytoolkit.googleapis.com/v1/accounts:'+method+'?key='+encodeURIComponent(env.FIREBASE_KEY),{
  method:'POST',redirect:'manual',headers:{'content-type':'application/json','X-Firebase-Locale':'zh-CN'},
  body:JSON.stringify(body),signal:AbortSignal.timeout(11000)})
}
async function sendOwnerLink(env,origin,b,now){
 const email=emailName(env.OWNER_EMAIL)
 if(!email||!origin)return fail(403,'owner_only')
 // Don't expose the configured address or let a caller choose another recipient or return URL.
 if(emailName(b.email)!==email)return reply({ok:true})
 if(!await permit(env.DB,'owner:mail',1,now,120000))return fail(429,'later')
 const nonce=crypto.randomUUID()
 const nonceHash=await digest(nonce)
 await env.DB.prepare('INSERT INTO report_links(nonce_hash,expires_ms) VALUES(?,?)').bind(nonceHash,now+900000).run()
 const result=await mailRequest(env,'sendOobCode',{requestType:'EMAIL_SIGNIN',email,canHandleCodeInApp:true,
  continueUrl:origin+'/?admin='+nonce}).catch(()=>null)
 if(!result?.ok){
  await env.DB.prepare('DELETE FROM report_links WHERE nonce_hash=?').bind(nonceHash).run()
  return fail(result?.status===429?429:503,result?'mail_failed':'mail_unreachable')
 }
 return reply({ok:true})
}
async function acceptOwnerLink(env,b,now){
 const email=emailName(env.OWNER_EMAIL),db=env.DB
 if(!email||typeof b.code!=='string'||!b.code||b.code.length>2048||
   typeof b.nonce!=='string'||!/^[a-f0-9-]{36}$/.test(b.nonce)||b.token!==undefined)return false
 const nonceHash=await digest(b.nonce)
 if(!await db.prepare('SELECT 1 FROM report_links WHERE nonce_hash=? AND expires_ms>?').bind(nonceHash,now).first())return false
 // Firebase ID tokens for password and link logins can look alike. Only the direct,
 // successful one-time email exchange can create the initial owner binding.
 const res=await mailRequest(env,'signInWithEmailLink',{email,oobCode:b.code})
 if(!res.ok)return false
 const result=await res.json()
 if(result.mfaPendingCredential||emailName(result.email)!==email||!result.localId||!result.idToken)return false
 const claims=await verified(env,result.idToken)
 if(!claims||claims.sub!==result.localId||emailName(claims.email)!==email||
    claims.auth_time*1000<now-900000||(env.OWNER_UID&&claims.sub!==env.OWNER_UID))return false
 const used=await db.prepare('DELETE FROM report_links WHERE nonce_hash=? AND expires_ms>? RETURNING nonce_hash')
  .bind(nonceHash,Date.now()).first()
 if(!used)return false
 const uid=await ownerDigest(env,claims.sub)
 await db.prepare('INSERT OR IGNORE INTO report_owner(slot,uid_hash,bound_ms) VALUES(1,?,?)').bind(uid,now).run()
 return (await db.prepare('SELECT uid_hash FROM report_owner WHERE slot=?').bind(1).first())?.uid_hash===uid
}
async function googleOwner(env,jwt,now){
 if(jwt.firebase.sign_in_provider!=='google.com'||jwt.auth_time*1000<now-900000)return false
 if(env.OWNER_UID&&jwt.sub!==env.OWNER_UID)return false
 if(!env.OWNER_EMAIL)return !!env.OWNER_UID
 if(emailName(jwt.email)!==emailName(env.OWNER_EMAIL))return false
 const row=await env.DB.prepare('SELECT uid_hash FROM report_owner WHERE slot=?').bind(1).first()
 return row?row.uid_hash===await ownerDigest(env,jwt.sub):!!env.OWNER_UID
}
export async function identity(req,env,action,origin){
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
 if(action==='android-redeem'){
  if(!isHex(b.secret)||!isHex(b.ticket))return fail(400,'format')
  const key=await androidGrant(await digest(b.secret),b.ticket)
  const row=await db.prepare('DELETE FROM device_approvals WHERE challenge=? AND used=0 AND expires_ms>? AND android_profile IS NOT NULL RETURNING owner,android_profile').bind(key,now).first()
  if(!row)return fail(401,'not_approved')
  const device=await issue(db,row.owner,'Android',now)
  return reply({...await device.json(),profile:JSON.parse(row.android_profile)})
 }
 if(action==='redeem'){
  if(typeof b.secret!=='string'||!alphabet.test(b.secret)||!['Windows','Mac','Android'].includes(b.client))return fail(400,'format')
  const ok=await db.prepare('UPDATE device_approvals SET used=1 WHERE challenge=? AND used=0 AND expires_ms>? RETURNING owner').bind(await digest(b.secret),now).first()
  return ok?issue(db,ok.owner,b.client,now):fail(401,'not_approved')
 }
 if(action==='admin-link')return sendOwnerLink(env,origin,b,now)
 const byLink=action==='admin'&&b.code!==undefined
 const androidLogin=action==='android-login'||(action==='mail-verify'&&b.android===true)
 if((androidLogin||b.challenge!==undefined||(action==='mail-send'&&b.android===true))&&!isHex(b.challenge))return fail(400,'challenge')
 let token=b.token,expectedEmail
 if(action==='mail-send'||action==='mail-verify'){
  const result=await mailCode(env,action,b,network,now,origin)
  if(result instanceof Response)return result
  token=result.token;expectedEmail=result.email
 }
 const jwt=byLink?null:await verified(env,token)
 if(!jwt&&!byLink)return fail(401,'verified_login_required')
 if(expectedEmail&&(jwt.email?.toLowerCase()!==expectedEmail||jwt.firebase.sign_in_provider!=='password'))return fail(401,'verified_login_required')
 if(action==='admin'){
  if(!(byLink?await acceptOwnerLink(env,b,now):await googleOwner(env,jwt,now)))return fail(403,'owner_only')
  const ranges={}
  for(const n of [7,30,90])ranges[n]=await report(db,n,now)
  const usage=await providerUsage(env,now).catch(()=>null)
  return reply({at:new Date(now).toISOString(),ranges,usage})
 }
 if(b.challenge!==undefined&&jwt.auth_time*1000<now-300000)return fail(400,'challenge')
 const subject=await digest('tf:firebase:'+jwt.iss+':'+jwt.sub)
 const owner=(await db.prepare('INSERT INTO identity_links(subject,owner,created_ms) VALUES(?,?,?) ON CONFLICT(subject) DO UPDATE SET subject=excluded.subject RETURNING owner')
   .bind(subject,await digest(crypto.randomUUID()),now).first()).owner
 if(androidLogin){
  const ticket=await digest(crypto.randomUUID())
  const key=await androidGrant(b.challenge,ticket)
  await db.prepare('INSERT INTO device_approvals(challenge,owner,expires_ms,android_profile) VALUES(?,?,?,?)')
    .bind(key,owner,now+180000,JSON.stringify(jwt.androidProfile)).run()
  return reply({ticket})
 }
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
 const res=await fetch('https://api.cloudflare.com/client/v4/graphql',{method:'POST',redirect:'manual',headers:{
  Authorization:'Bearer '+env.CF_ANALYTICS_TOKEN,'content-type':'application/json'
 },body:JSON.stringify({query,variables:{account:env.CF_ACCOUNT,start:day(now)+'T00:00:00Z',end:new Date(now).toISOString(),date:day(now)}}),signal:AbortSignal.timeout(5500)})
 if(!res.ok)return null
 const result=await res.json(),a=result.data?.viewer?.accounts?.[0]
 if(!a||result.errors?.length)return null
 const w=a.workersInvocationsAdaptive?.[0]?.sum,d=a.d1AnalyticsAdaptiveGroups?.[0]?.sum
 return {requests:w?.requests??null,errors:w?.errors??null,reads:d?.rowsRead??null,writes:d?.rowsWritten??null}
}

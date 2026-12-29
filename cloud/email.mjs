import {digest,reply,fail,sessionTtl,touchSession} from './devices.mjs'
import {normalizeEmail,validEmail,validPurpose,mailReady,permit,sendMailCode,consumeMailCode} from './mailCode.mjs'
export {permit} from './mailCode.mjs'

const hex=bytes=>Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('')
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)))
const encode=s=>new TextEncoder().encode(s)
const ttl=sessionTtl
const clients=new Set(['web','Android','Windows','Mac'])
const proofPattern=/^[0-9a-f]{64}$/
const codePattern=/^\d{6}$/
const uuidPattern=/^[a-f0-9-]{36}$/

async function verifyValue(proof,salt){
 const key=await crypto.subtle.importKey('raw',encode(proof),'PBKDF2',false,['deriveBits'])
 const derived=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',iterations:100000,salt:encode(salt)},key,256)
 return hex(new Uint8Array(derived))
}
async function matches(a,b){
 // Compare via platform HMAC verify without short-circuit string equality.
 const key=await crypto.subtle.importKey('raw',encode(a),{name:'HMAC',hash:'SHA-256'},false,['verify'])
 const candidate=await crypto.subtle.importKey('raw',encode(b),{name:'HMAC',hash:'SHA-256'},false,['sign'])
 const data=encode('todoflow:verify:v1')
 return crypto.subtle.verify('HMAC',key,await crypto.subtle.sign('HMAC',candidate,data),data)
}
export function maskEmail(email){
 const [local,domain]=normalizeEmail(email).split('@')
 const initial=Array.from(local||'')[0]||''
 return initial&&domain?initial+'•••@'+domain.slice(0,100):''
}
export async function emailAccess(req,env,action){
 if(req.method!=='POST')return fail(405,'method')
 if(req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')return fail(415,'json_required')
 const db=env.DB,now=Date.now()
 if(action==='logout'){
   const session=req.headers.get('x-todoflow-session')||/^Bearer (tfd_[0-9a-f]{64})$/.exec(req.headers.get('authorization')||'')?.[1]
   if(!session||!/^tf[wd]_[0-9a-f]{64}$/.test(session))return fail(401,'sign_in_required')
   await db.prepare('DELETE FROM desktop_devices WHERE digest=?').bind(await digest(session)).run()
   return reply({ok:true})
 }
 if(!['email-send','register','login','email-login','email-reset'].includes(action))return fail(404,'not_found')
 if(Number(req.headers.get('content-length'))>4096)return fail(413,'too_large')
 const bytes=await req.arrayBuffer()
 if(bytes.byteLength>4096)return fail(413,'too_large')
 let body
 try{body=JSON.parse(new TextDecoder().decode(bytes))}catch{return fail(400,'format')}
 if(!body||typeof body!=='object'||Array.isArray(body))return fail(400,'format')
 const email=normalizeEmail(body.email)
 const client=body.client
 if(!validEmail(email)||!clients.has(client))return fail(400,'format')
 const network=await digest('tf:login-net:'+(req.headers.get('cf-connecting-ip')||'shared'))
 if(!await permit(db,'total',300,now,60000)||
    !await permit(db,'net:'+network,100,now,600000))return fail(429,'later')
 const address=await digest('todoflow:address:v1:'+email)

 if(action==='email-send'){
   if(!validPurpose(body.purpose))return fail(400,'format')
   if(!mailReady(env))return fail(503,'mail_disabled')
   if(!await permit(db,'mail:check:'+network,25,now,600000))return fail(429,'later')
   const existing=await db.prepare('SELECT 1 FROM email_accounts WHERE address_hash=?').bind(address).first()
   if(body.purpose==='register'&&existing)return fail(409,'email_exists')
   if(body.purpose!=='register'&&!existing)return fail(404,'account_not_found')
   return sendMailCode(env,email,body.purpose,network,now)
 }

 if(!await permit(db,'account:'+address,15,now,600000))return fail(429,'later')

 if(action==='register'){
   if(typeof body.proof!=='string'||!proofPattern.test(body.proof)||
      typeof body.code!=='string'||!codePattern.test(body.code)||
      typeof body.requestId!=='string'||!uuidPattern.test(body.requestId))return fail(400,'format')
   if(!mailReady(env))return fail(503,'mail_disabled')
   const consumed=await consumeMailCode(env,email,'register',body.requestId,body.code,now)
   if(consumed!==true)return consumed
   const owner=random(),salt=random(),verifier=await verifyValue(body.proof,salt)
   const created=await db.prepare(
     'INSERT INTO email_accounts(address_hash,owner,salt,verifier,created_ms) VALUES(?,?,?,?,?) '+
     'ON CONFLICT(address_hash) DO NOTHING'
   ).bind(address,owner,salt,verifier,now).run()
   if(!created.meta.changes)return fail(409,'email_exists')
   return issue(db,owner,client,now,email)
 }

 if(action==='login'){
   if(typeof body.proof!=='string'||!proofPattern.test(body.proof))return fail(400,'format')
   const row=await db.prepare('SELECT owner,salt,verifier FROM email_accounts WHERE address_hash=?').bind(address).first()
   const salt=row?.salt||random()
   const verifier=await verifyValue(body.proof,salt)
   if(!await matches(row?.verifier||random(),verifier)||!row)return fail(401,'invalid_login')
   return issue(db,row.owner,client,now,email)
 }

 if(action==='email-login'){
   if(typeof body.code!=='string'||!codePattern.test(body.code)||
      typeof body.requestId!=='string'||!uuidPattern.test(body.requestId))return fail(400,'format')
   if(!mailReady(env))return fail(503,'mail_disabled')
   const consumed=await consumeMailCode(env,email,'login',body.requestId,body.code,now)
   if(consumed!==true)return consumed
   const row=await db.prepare('SELECT owner FROM email_accounts WHERE address_hash=?').bind(address).first()
   if(!row)return fail(401,'invalid_code')
   return issue(db,row.owner,client,now,email)
 }

 // email-reset
 if(typeof body.proof!=='string'||!proofPattern.test(body.proof)||
    typeof body.code!=='string'||!codePattern.test(body.code)||
    typeof body.requestId!=='string'||!uuidPattern.test(body.requestId))return fail(400,'format')
 if(!mailReady(env))return fail(503,'mail_disabled')
 const consumed=await consumeMailCode(env,email,'reset',body.requestId,body.code,now)
 if(consumed!==true)return consumed
 const salt=random(),verifier=await verifyValue(body.proof,salt)
 const updated=await db.prepare(
   'UPDATE email_accounts SET salt=?,verifier=? WHERE address_hash=? RETURNING owner'
 ).bind(salt,verifier,address).first()
 if(!updated)return fail(401,'invalid_code')
 await db.batch([
   db.prepare('DELETE FROM desktop_devices WHERE owner=?').bind(updated.owner),
   db.prepare('DELETE FROM device_approvals WHERE owner=?').bind(updated.owner)
 ])
 return issue(db,updated.owner,client,now,email)
}
export async function issue(db,owner,client,now,email){
 const web=client==='web',token=(web?'tfw_':'tfd_')+random(),id=crypto.randomUUID(),expires=now+ttl
 const label=web?'网页 · 浏览器':client+' · 应用'
 await db.batch([
   db.prepare('DELETE FROM login_limits WHERE bucket IN (SELECT bucket FROM login_limits WHERE ends_ms<=? LIMIT 100)').bind(now),
   db.prepare('DELETE FROM desktop_devices WHERE owner=? AND expires_ms<=?').bind(owner,now),
   db.prepare('INSERT INTO desktop_devices(digest,device_id,owner,label,expires_ms) VALUES(?,?,?,?,?)').bind(await digest(token),id,owner,label,expires),
   db.prepare('DELETE FROM desktop_devices WHERE owner=? AND device_id IN (SELECT device_id FROM desktop_devices WHERE owner=? ORDER BY expires_ms DESC,rowid DESC LIMIT -1 OFFSET 32)').bind(owner,owner)
 ])
 const hint=email?normalizeEmail(email):''
 return reply({
   token,id,expires,
   ...(web?{space:owner,...(hint?{hint}:{})}:hint?{profile:{provider:'邮箱',name:'',hint,photo:''}}:{})
 })
}
export async function webOwner(db,session,ctx){
 if(!/^tfw_[0-9a-f]{64}$/.test(session))return null
 const hash=await digest(session),now=Date.now()
 const row=await db.prepare('SELECT owner,expires_ms FROM desktop_devices WHERE digest=? AND expires_ms>?').bind(hash,now).first()
 if(!row?.owner)return null
 touchSession(db,hash,row.expires_ms,now,ctx)
 return row.owner
}

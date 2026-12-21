import {digest,reply,fail} from './devices.mjs'
const hex=bytes=>Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('')
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)))
const encode=s=>new TextEncoder().encode(s)
const ttl=7*86400000
async function verifyValue(proof,salt){
 const key=await crypto.subtle.importKey('raw',encode(proof),'PBKDF2',false,['deriveBits'])
 const derived=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',iterations:100000,salt:encode(salt)},key,256)
 return hex(new Uint8Array(derived))
}
async function matches(a,b){
 // Compare via the platform implementation without a short-circuit string comparison.
 const key=await crypto.subtle.importKey('raw',encode(a),{name:'HMAC',hash:'SHA-256'},false,['verify'])
 const candidate=await crypto.subtle.importKey('raw',encode(b),{name:'HMAC',hash:'SHA-256'},false,['sign'])
 const data=encode('todoflow:verify:v1')
 return crypto.subtle.verify('HMAC',key,await crypto.subtle.sign('HMAC',candidate,data),data)
}
export async function permit(db,bucket,limit,now,period){
 const row=await db.prepare('INSERT INTO login_limits(bucket,ends_ms,attempts) VALUES(?,?,1) ON CONFLICT(bucket) DO UPDATE SET attempts=CASE WHEN ends_ms<=? THEN 1 ELSE attempts+1 END, ends_ms=CASE WHEN ends_ms<=? THEN excluded.ends_ms ELSE ends_ms END RETURNING attempts').bind(bucket,now+period,now,now).first()
 return row.attempts<=limit
}
export async function emailAccess(req,db,action){
 if(req.method!=='POST')return fail(405,'method')
 if(req.headers.get('content-type')?.split(';')[0]!=='application/json')return fail(415,'json_required')
 const now=Date.now()
 if(action==='logout'){
   const session=req.headers.get('x-todoflow-session')||/^Bearer (tfd_[0-9a-f]{64})$/.exec(req.headers.get('authorization')||'')?.[1]
   if(!session||!/^tf[wd]_[0-9a-f]{64}$/.test(session))return fail(401,'sign_in_required')
   await db.prepare('DELETE FROM desktop_devices WHERE digest=?').bind(await digest(session)).run()
   return reply({ok:true})
 }
 if(!['register','login'].includes(action))return fail(404,'not_found')
 if(Number(req.headers.get('content-length'))>2048)return fail(413,'too_large')
 const bytes=await req.arrayBuffer()
 if(bytes.byteLength>2048)return fail(413,'too_large')
 let body
 try{body=JSON.parse(new TextDecoder().decode(bytes))}catch{return fail(400,'format')}
 const email=typeof body?.email==='string'?body.email.trim().toLowerCase():''
 if(email.length>254||!/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email)||
    typeof body?.proof!=='string'||!/^[0-9a-f]{64}$/.test(body.proof)||
    !['web','Android','Windows','Mac'].includes(body.client))return fail(400,'format')
 const address=await digest('todoflow:address:v1:'+email)
 const ip=req.headers.get('cf-connecting-ip')
 if(!await permit(db,'total',300,now,60000)||
    (ip&&!await permit(db,'net:'+await digest(ip),100,now,600000))||
    !await permit(db,'account:'+address,15,now,600000))return fail(429,'later')
 const row=await db.prepare('SELECT owner,salt,verifier FROM email_accounts WHERE address_hash=?').bind(address).first()
 const salt=row?.salt||random()
 const verifier=await verifyValue(body.proof,salt)
 let owner=row?.owner
 if(action==='register'){
   owner=random()
   const created=await db.prepare('INSERT INTO email_accounts(address_hash,owner,salt,verifier,created_ms) VALUES(?,?,?,?,?) ON CONFLICT(address_hash) DO NOTHING').bind(address,owner,salt,verifier,now).run()
   if(!created.meta.changes)return fail(409,'registration_failed')
 }else if(!await matches(row?.verifier||random(),verifier)||!row)return fail(401,'invalid_login')
 return issue(db,owner,body.client,now)
}
export async function issue(db,owner,client,now){
 const web=client==='web',token=(web?'tfw_':'tfd_')+random(),id=crypto.randomUUID(),expires=now+ttl
 const label=web?'网页 · 浏览器':client+' · 应用'
 await db.batch([
   db.prepare('DELETE FROM login_limits WHERE bucket IN (SELECT bucket FROM login_limits WHERE ends_ms<=? LIMIT 100)').bind(now),
   db.prepare('DELETE FROM desktop_devices WHERE owner=? AND expires_ms<=?').bind(owner,now),
   db.prepare('INSERT INTO desktop_devices(digest,device_id,owner,label,expires_ms) VALUES(?,?,?,?,?)').bind(await digest(token),id,owner,label,expires),
   db.prepare('DELETE FROM desktop_devices WHERE owner=? AND device_id IN (SELECT device_id FROM desktop_devices WHERE owner=? ORDER BY expires_ms DESC,rowid DESC LIMIT -1 OFFSET 16)').bind(owner,owner)
 ])
 return reply({token,id,expires,...(web?{space:owner}:{})})
}
export async function webOwner(db,session){
 if(!/^tfw_[0-9a-f]{64}$/.test(session))return null
 const row=await db.prepare('SELECT owner FROM desktop_devices WHERE digest=? AND expires_ms>?').bind(await digest(session),Date.now()).first()
 return row?.owner||null
}

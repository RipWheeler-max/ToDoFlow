import {digest,fail,reply} from './devices.mjs'
import {sendCode} from './mailProvider.mjs'

const bytes=s=>new TextEncoder().encode(s)
const purposes=new Set(['register','login','reset'])
export function normalizeEmail(value){
 return typeof value==='string'?value.trim().toLowerCase():''
}
export function validEmail(value){
 const s=normalizeEmail(value)
 if(s.length<3||s.length>254||s.includes('..')||/[\u0000-\u001f\u007f\s]/.test(s))return false
 const parts=s.split('@')
 if(parts.length!==2)return false
 const [local,domain]=parts
 return !!local&&!local.startsWith('.')&&!local.endsWith('.')&&
   /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(domain)
}
export function validPurpose(value){
 return typeof value==='string'&&purposes.has(value)
}
export function resendReady(env){
 return !!env.RESEND_API_KEY&&validEmail(env.LOGIN_MAIL_FROM||'')
}
export function smtpReady(env){
 const host=(env.SMTP_HOST||'smtp.gmail.com').trim().toLowerCase()
 const port=Number(env.SMTP_PORT||'465')
 return !!env.SMTP_PASS&&validEmail(env.SMTP_USER||'')&&
   /^[a-z0-9.-]+$/.test(host)&&port===465
}
export function mailReady(env){
 return env.LOGIN_MAIL_ENABLED==='true'&&env.LOGIN_MAIL_KEY?.length>=32&&
   (resendReady(env)||smtpReady(env))
}
function randomCode(){
 const buffer=new Uint32Array(1)
 do{crypto.getRandomValues(buffer)}while(buffer[0]>=4294000000)
 return String(buffer[0]%1000000).padStart(6,'0')
}
async function proofFor(env,purpose,addressKey,requestId,code){
 const key=await crypto.subtle.importKey('raw',bytes(env.LOGIN_MAIL_KEY),{name:'HMAC',hash:'SHA-256'},false,['sign'])
 const value=await crypto.subtle.sign('HMAC',key,bytes(JSON.stringify(['tf:email-code:1',purpose,addressKey,requestId,code])))
 return btoa(String.fromCharCode(...new Uint8Array(value)))
}
export async function permit(db,bucket,limit,now,period){
 const row=await db.prepare(
   'INSERT INTO login_limits(bucket,ends_ms,attempts) VALUES(?,?,1) '+
   'ON CONFLICT(bucket) DO UPDATE SET attempts=CASE WHEN ends_ms<=? THEN 1 ELSE attempts+1 END, '+
   'ends_ms=CASE WHEN ends_ms<=? THEN excluded.ends_ms ELSE ends_ms END RETURNING attempts'
 ).bind(bucket,now+period,now,now).first()
 return row.attempts<=limit
}
// Codes are namespaced by purpose so a login code can never be replayed for register or reset.
// Rate limits are shared per email address across all purposes.
export async function sendMailCode(env,email,purpose,network,now){
 if(!mailReady(env))return fail(503,'mail_disabled')
 if(!validEmail(email)||!validPurpose(purpose))return fail(400,'format')
 const db=env.DB
 const emailHash=await digest('tf:mail-email:'+email)
 const addressKey=await digest('tf:mail:'+purpose+':'+email)
 if(!await permit(db,'mail:net:'+network,20,now,600000)||
    !await permit(db,'mail:cool:'+emailHash,1,now,60000)||
    !await permit(db,'mail:hour:'+emailHash,6,now,3600000)||
    !await permit(db,'mail:all',90,now,86400000))return fail(429,'later')
 const code=randomCode(),requestId=crypto.randomUUID()
 const proof=await proofFor(env,purpose,addressKey,requestId,code)
 await db.prepare('INSERT OR REPLACE INTO login_mail_codes(address,request_id,proof,expires_ms,attempts) VALUES(?,?,?,?,0)')
   .bind(addressKey,requestId,proof,now+300000).run()
 try{await sendCode(env,email,code,requestId,purpose)}
 catch{
   await db.prepare('DELETE FROM login_mail_codes WHERE address=? AND request_id=?').bind(addressKey,requestId).run()
   return fail(503,'mail_unavailable')
 }
 return reply({requestId,expiresIn:300})
}
// Each attempt consumes a slot atomically, including simultaneous submissions.
// A successful match sets attempts=5 so the code can never be replayed.
export async function consumeMailCode(env,email,purpose,requestId,code,now){
 if(!mailReady(env))return fail(503,'mail_disabled')
 if(!validEmail(email)||!validPurpose(purpose)||
    typeof code!=='string'||!/^\d{6}$/.test(code)||
    typeof requestId!=='string'||!/^[a-f0-9-]{36}$/.test(requestId))return fail(400,'format')
 const addressKey=await digest('tf:mail:'+purpose+':'+email)
 const proof=await proofFor(env,purpose,addressKey,requestId,code)
 const match=await env.DB.prepare(
   'UPDATE login_mail_codes SET attempts=CASE WHEN proof=? THEN 5 ELSE attempts+1 END '+
   'WHERE address=? AND request_id=? AND attempts<5 AND expires_ms>? RETURNING proof=? AS ok'
 ).bind(proof,addressKey,requestId,now,proof).first()
 return match?.ok?true:fail(401,'invalid_code')
}

import {digest,fail,reply} from './devices.mjs'
import {permit} from './email.mjs'
import {firebaseEmailToken,sendCode} from './mailProvider.mjs'

const emailPattern=/^[a-z0-9.!#$%&'*+/=?^_{}|~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i
const bytes=s=>new TextEncoder().encode(s)
export function mailReady(env){
 return env.LOGIN_MAIL_ENABLED==='true'&&!!env.RESEND_API_KEY&&
   emailPattern.test(env.LOGIN_MAIL_FROM||'')&&env.LOGIN_MAIL_KEY?.length>=32&&
   !!env.FIREBASE_SIGNER_EMAIL&&!!env.FIREBASE_SIGNER_KEY
}
function randomCode(){
 const buffer=new Uint32Array(1)
 do{crypto.getRandomValues(buffer)}while(buffer[0]>=4294000000)
 return String(buffer[0]%1000000).padStart(6,'0')
}
async function proofFor(env,address,request,challenge,code){
 const key=await crypto.subtle.importKey('raw',bytes(env.LOGIN_MAIL_KEY),{name:'HMAC',hash:'SHA-256'},false,['sign'])
 const value=await crypto.subtle.sign('HMAC',key,bytes(JSON.stringify(['tf:login-code:1',address,request,challenge??null,code])))
 return btoa(String.fromCharCode(...new Uint8Array(value)))
}
// No provider identity is minted before the code has been consumed atomically.
// A valid code cannot authorize another browser request or a different device.
export async function mailCode(env,action,b,network,now,origin){
 if(!mailReady(env))return fail(503,'mail_disabled')
 const email=typeof b.email==='string'?b.email.trim().toLowerCase():''
 if(email.length>254||!emailPattern.test(email)||email.includes('..'))return fail(400,'format')
 // Keep a phone request bound to ticket redemption even if the final form is changed.
 const challenge=b.android===true?'android:'+b.challenge:b.challenge
 const address=await digest('tf:mail:'+email),db=env.DB
 if(action==='mail-send'){
   if(!await permit(db,'mail:net:'+network,12,now,600000)||
      !await permit(db,'mail:cool:'+address,1,now,60000)||
      !await permit(db,'mail:hour:'+address,5,now,3600000)||
      !await permit(db,'mail:all',90,now,86400000))return fail(429,'later')
   const code=randomCode(),requestId=crypto.randomUUID()
   const proof=await proofFor(env,address,requestId,challenge,code)
   await db.prepare('INSERT OR REPLACE INTO login_mail_codes(address,request_id,proof,expires_ms,attempts) VALUES(?,?,?,?,0)')
    .bind(address,requestId,proof,now+300000).run()
   try{await sendCode(env,email,code,requestId)}
   catch{
     await db.prepare('DELETE FROM login_mail_codes WHERE address=? AND request_id=?').bind(address,requestId).run()
     return fail(503,'mail_unavailable')
   }
   return reply({requestId})
 }
 if(typeof b.code!=='string'||!/^\d{6}$/.test(b.code)||typeof b.requestId!=='string'||!/^[a-f0-9-]{36}$/.test(b.requestId))return fail(400,'format')
 const proof=await proofFor(env,address,b.requestId,challenge,b.code)
 // Each attempt consumes a slot, including simultaneous submissions. Success locks
 // the row before the external call. Retries and replays cannot reuse this grant.
 const match=await db.prepare('UPDATE login_mail_codes SET attempts=CASE WHEN proof=? THEN 5 ELSE attempts+1 END WHERE address=? AND request_id=? AND attempts<5 AND expires_ms>? RETURNING proof=? AS ok')
   .bind(proof,address,b.requestId,now,proof).first()
 if(!match?.ok)return fail(401,'invalid_code')
 const token=await firebaseEmailToken(env,email,origin)
 return {token,email}
}

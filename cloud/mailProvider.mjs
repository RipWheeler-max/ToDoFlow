// Server-only adapters. Redirects must never forward a bearer credential.
const post=async(url,body,headers={})=>{
 const r=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(6500),
   headers:{'content-type':'application/json',...headers},body:typeof body==='string'?body:JSON.stringify(body)})
 if(!r.ok)throw Error('Authentication provider unavailable')
 return r.json()
}
export async function sendCode(env,email,code,requestId){
 const result=await post('https://api.resend.com/emails',{
   from:'ToDoFlow <'+env.LOGIN_MAIL_FROM+'>',to:[email],subject:'ToDoFlow 登录验证码',
   text:'本次登录验证码为 '+code+'，5 分钟内有效。请勿向任何人转发。若非本人操作，请忽略此邮件。'
 },{Authorization:'Bearer '+env.RESEND_API_KEY,'Idempotency-Key':'tf-login-'+requestId})
 if(!result.id)throw Error('Mail delivery unavailable')
}
const base64url=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
const encode=text=>new TextEncoder().encode(text)
const json64=value=>base64url(encode(JSON.stringify(value)))
const googleToken='https://oauth2.googleapis.com/token'
async function authorization(env){
 const now=Math.floor(Date.now()/1000)
 const header=json64({alg:'RS256',typ:'JWT'})
 const claims=json64({iss:env.FIREBASE_SIGNER_EMAIL,scope:'https://www.googleapis.com/auth/identitytoolkit',
    aud:googleToken,iat:now,exp:now+300})
 const message=header+'.'+claims
 const pem=env.FIREBASE_SIGNER_KEY.replace(/\\n/g,'\n').replace(/-----[A-Z ]+-----|\s/g,'')
 const key=await crypto.subtle.importKey('pkcs8',Uint8Array.from(atob(pem),c=>c.charCodeAt(0)),
   {name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign'])
 const signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,encode(message))
 const body=new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:message+'.'+base64url(new Uint8Array(signature))})
 const r=await post(googleToken,body.toString(),{'content-type':'application/x-www-form-urlencoded'})
 if(!r.access_token)throw Error('Email sign-in unavailable')
 return 'Bearer '+r.access_token
}
// Use Firebase's own email sign-in path so the resulting ID belongs to the
// configured Firebase project. Never map an unverified legacy email to a UID.
export async function firebaseEmailToken(env,email,origin){
 const accounts='https://identitytoolkit.googleapis.com/v1/accounts:'
 const {oobLink}=await post(accounts+'sendOobCode',{
  targetProjectId:env.FIREBASE_PROJECT,requestType:'EMAIL_SIGNIN',returnOobLink:true,
  email,continueUrl:origin+'/',canHandleCodeInApp:true
 },{Authorization:await authorization(env)})
 const link=new URL(oobLink)
 const oobCode=link.searchParams.get('oobCode')||new URL(link.searchParams.get('link')||link.href).searchParams.get('oobCode')
 if(!oobCode)throw Error('Email sign-in unavailable')
 const {idToken}=await post(accounts+'signInWithEmailLink?key='+encodeURIComponent(env.FIREBASE_KEY),{email,oobCode})
 if(!idToken)throw Error('Email sign-in unavailable')
 return idToken
}

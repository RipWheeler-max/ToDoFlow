// Server-only Resend adapter. Redirects must never forward the API key.
const messages={
 register:{
   subject:'ToDoFlow 注册验证码',
   text:code=>'你正在注册 ToDoFlow 账号，验证码为 '+code+'，5 分钟内有效。请勿向任何人转发。若非本人操作，请忽略此邮件。'
 },
 login:{
   subject:'ToDoFlow 登录验证码',
   text:code=>'本次登录验证码为 '+code+'，5 分钟内有效。请勿向任何人转发。若非本人操作，请忽略此邮件。'
 },
 reset:{
   subject:'ToDoFlow 重置密码验证码',
   text:code=>'你正在重置 ToDoFlow 登录密码，验证码为 '+code+'，5 分钟内有效。重置完成后其他已登录设备将退出。请勿向任何人转发。'
 }
}
export async function sendCode(env,email,code,requestId,purpose='login'){
 const copy=messages[purpose]||messages.login
 const r=await fetch('https://api.resend.com/emails',{
   method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
   headers:{
     'content-type':'application/json',
     Authorization:'Bearer '+env.RESEND_API_KEY,
     'Idempotency-Key':'tf-mail-'+requestId
   },
   body:JSON.stringify({
     from:'ToDoFlow <'+env.LOGIN_MAIL_FROM+'>',
     to:[email],
     subject:copy.subject,
     text:copy.text(code)
   })
 })
 if(!r.ok)throw Error('Mail delivery unavailable')
 const result=await r.json()
 if(!result?.id)throw Error('Mail delivery unavailable')
}

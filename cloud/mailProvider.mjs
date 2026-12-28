// Server-only mail delivery adapters: Resend HTTP API or SMTP (implicit TLS port 465 via cloudflare:sockets).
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
const encoder=new TextEncoder()
const decoder=new TextDecoder()
function toBase64(text){
 const bytes=encoder.encode(text)
 let binary=''
 for(let i=0;i<bytes.length;i++)binary+=String.fromCharCode(bytes[i])
 return btoa(binary)
}
function wrap76(b64){
 const lines=[]
 for(let i=0;i<b64.length;i+=76)lines.push(b64.slice(i,i+76))
 return lines.join('\r\n')
}
function safeHeaderEmail(value){
 const s=typeof value==='string'?value.trim():''
 if(!s||/[\r\n<>]/.test(s))throw Error('Invalid mail address')
 return s
}
function hasResend(env){
 return !!env.RESEND_API_KEY&&!!env.LOGIN_MAIL_FROM
}
async function sendResend(env,email,copy,code,requestId){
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
function buildMime(from,to,subject,text,requestId){
 const safeFrom=safeHeaderEmail(from)
 const safeTo=safeHeaderEmail(to)
 const encodedSubject='=?UTF-8?B?'+toBase64(subject)+'?='
 const body=wrap76(toBase64(text))
 const msgDomain=safeFrom.split('@')[1]||'todoflow.local'
 return [
   'From: ToDoFlow <'+safeFrom+'>',
   'To: <'+safeTo+'>',
   'Subject: '+encodedSubject,
   'Date: '+new Date().toUTCString(),
   'Message-ID: <'+requestId+'@'+msgDomain+'>',
   'MIME-Version: 1.0',
   'Content-Type: text/plain; charset=UTF-8',
   'Content-Transfer-Encoding: base64',
   '',
   body,
   ''
 ].join('\r\n')
}
function expectCode(response,expected){
 const lines=response.trim().split(/\r?\n/)
 const last=lines[lines.length-1]||''
 const code=String(expected)
 if(last!==code&&!last.startsWith(code+' '))throw Error('SMTP rejected command')
}
export async function sendSmtp(env,email,copy,code,requestId,connector){
 const host=(env.SMTP_HOST||'smtp.gmail.com').trim().toLowerCase()
 const port=Number(env.SMTP_PORT||'465')
 if(!/^[a-z0-9.-]+$/.test(host)||port!==465)throw Error('Invalid SMTP config')
 const user=safeHeaderEmail(env.SMTP_USER)
 const to=safeHeaderEmail(email)
 const rawPass=typeof env.SMTP_PASS==='string'?env.SMTP_PASS:''
 const pass=host==='smtp.gmail.com'?rawPass.replace(/\s+/g,''):rawPass
 if(!pass||/[\r\n]/.test(pass))throw Error('Invalid SMTP password')
 const connectFn=connector||(await import('cloudflare:sockets')).connect
 let timer
 let socket
 const timeout=new Promise((_,reject)=>{
   timer=setTimeout(()=>{try{socket?.close?.()}catch{};reject(Error('SMTP timeout'))},12000)
 })
 const work=(async()=>{
   socket=connectFn({hostname:host,port},{secureTransport:'on'})
   const reader=socket.readable.getReader()
   const writer=socket.writable.getWriter()
   let buffer=''
   async function readReply(){
     while(true){
       let idx
       while((idx=buffer.indexOf('\n'))>=0){
         const line=buffer.slice(0,idx).replace(/\r$/,'')
         buffer=buffer.slice(idx+1)
         // Final line of an SMTP reply has a space after the 3-digit code (not '-').
         if(/^\d{3}(?: |$)/.test(line))return line
       }
       const {value,done}=await reader.read()
       if(done)throw Error('SMTP connection closed')
       buffer+=decoder.decode(value,{stream:true})
       if(buffer.length>16384)throw Error('SMTP reply too large')
     }
   }
   async function cmd(line,codeNum){
     await writer.write(encoder.encode(line+'\r\n'))
     const reply=await readReply()
     expectCode(reply,codeNum)
     return reply
   }
   try{
     expectCode(await readReply(),220)
     await cmd('EHLO todoflow-cloud.local',250)
     await cmd('AUTH LOGIN',334)
     await cmd(toBase64(user),334)
     await cmd(toBase64(pass),235)
     await cmd('MAIL FROM:<'+user+'>',250)
     await cmd('RCPT TO:<'+to+'>',250)
     await cmd('DATA',354)
     const mime=buildMime(user,to,copy.subject,copy.text(code),requestId)
     await cmd(mime+'\r\n.',250)
     await writer.write(encoder.encode('QUIT\r\n')).catch(()=>{})
   }finally{
     await reader.cancel().catch(()=>{})
     await writer.close().catch(()=>{})
     try{socket?.close?.()}catch{}
   }
 })()
 try{await Promise.race([work,timeout])}
 finally{clearTimeout(timer)}
}
export async function sendCode(env,email,code,requestId,purpose='login'){
 const copy=messages[purpose]||messages.login
 if(hasResend(env))return sendResend(env,email,copy,code,requestId)
 return sendSmtp(env,email,copy,code,requestId)
}

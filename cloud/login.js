import {emailCredential,normalizeEmail,validEmailAddress,authErrorText} from './email.mjs'

const get=id=>document.getElementById(id)
const form=get('emailLogin'),submit=get('submit'),error=get('error'),info=get('info')
const params=new URLSearchParams(location.search)
const admin=params.has('admin')
const nonce=params.get('admin')
const codeParam=params.get('mode')==='signIn'?params.get('oobCode'):null
if(params.has('oobCode'))history.replaceState(null,'',admin?'/?admin':'/')

const ownerForm=get('ownerLogin'),requestOwner=get('requestOwner'),google=get('google')
const loginTab=get('loginTab'),registerTab=get('registerTab')
const passwordMethod=get('passwordMethod'),codeMethod=get('codeMethod')
const mailButton=get('sendCode'),pin=get('mailPin')
const emailInput=get('email'),passwordInput=get('password'),againInput=get('again')
const togglePass=get('togglePass'),eyeIcon=get('eyeIcon')
let showPassword=false
const eyeOpen='<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>'
const eyeOff='<path d="M10.7 5.1A10.7 10.7 0 0 1 12 5c6.4 0 10 7 10 7a17.7 17.7 0 0 1-3.2 4.1"/><path d="M6.6 6.6A17.7 17.7 0 0 0 2 12s3.6 7 10 7a10.4 10.4 0 0 0 5.4-1.6"/><path d="M2 2l20 20"/>'
function syncPasswordVisibility(){
 passwordInput.type=showPassword?'text':'password'
 againInput.type=showPassword?'text':'password'
 if(togglePass){
   togglePass.setAttribute('aria-pressed',String(showPassword))
   togglePass.setAttribute('aria-label',showPassword?'隐藏密码':'显示密码')
 }
 if(eyeIcon)eyeIcon.innerHTML=showPassword?eyeOff:eyeOpen
}
if(togglePass)togglePass.onclick=()=>{showPassword=!showPassword;syncPasswordVisibility()}

const address=()=>normalizeEmail(emailInput.value)
let sdk,auth,mailEnabled=false,ready=false
let mode='login' // 'login' | 'register' | 'reset'
let method='password' // 'password' | 'code'
let requestId='',waitUntil=0,countdown,locked=false,finished=false

function message(text){
 info.textContent=text
 info.hidden=!text
}
function cooldown(){
 const left=Math.ceil((waitUntil-Date.now())/1000)
 mailButton.disabled=locked||!mailEnabled||left>0
 mailButton.textContent=left>0?left+' 秒后重发':requestId?'重新发送':'获取验证码'
 if(left<=0)clearInterval(countdown)
}
function busy(b){
 locked=b
 for(const el of [submit,loginTab,registerTab,passwordMethod,codeMethod,get('reset'),get('backToLogin'),
   emailInput,passwordInput,againInput,pin,togglePass,requestOwner,google]){
   if(el)el.disabled=b
 }
 cooldown()
}
function showView(nextMode,nextMethod=method){
 if(finished||admin||!ready)return
 if(nextMode!==mode){requestId='';waitUntil=0;clearInterval(countdown);pin.value=''}
 mode=nextMode
 method=nextMethod
 const isLogin=mode==='login'
 const isRegister=mode==='register'
 const isReset=mode==='reset'
 const needsPassword=!isLogin||method==='password'
 const needsCode=isRegister||isReset||(isLogin&&method==='code')
 const needsConfirm=isRegister||isReset

 form.hidden=false
 get('emailTabs').hidden=isReset
 get('methodTabs').hidden=!isLogin
 loginTab.setAttribute('aria-pressed',String(isLogin))
 registerTab.setAttribute('aria-pressed',String(isRegister))
 passwordMethod.setAttribute('aria-pressed',String(method==='password'))
 codeMethod.setAttribute('aria-pressed',String(method==='code'))

 get('heading').textContent=isRegister?'注册云清单':isReset?'重置密码':'登录云清单'
 get('subtitle').textContent=isRegister?'设置密码并验证邮箱，之后可用密码或验证码登录。':
   isReset?'输入注册邮箱与验证码，设置新密码。':'使用同一个邮箱账号，在四端同步你的清单。'

 get('passField').hidden=!needsPassword
 get('passLabel').textContent=isRegister?'设置 ToDoFlow 密码':isReset?'设置新密码':'ToDoFlow 密码'
 passwordInput.required=needsPassword
 passwordInput.autocomplete=needsConfirm?'new-password':'current-password'
 passwordInput.placeholder=needsConfirm?'请设置 6–128 位独立密码':'请输入 ToDoFlow 密码'

 get('confirm').hidden=!needsConfirm
 againInput.required=needsConfirm

 get('mailField').hidden=!needsCode
 pin.required=needsCode
 get('emailHint').hidden=!isRegister

 get('other').hidden=isRegister
 get('reset').hidden=!(isLogin&&method==='password')
 get('backToLogin').hidden=!isReset

 const notice=get('notice')
 if(needsCode&&!mailEnabled){
   notice.textContent='邮箱验证码服务尚未启用，请联系维护者完成发信配置。已注册账号仍可使用密码登录。'
   notice.hidden=false
 }else if(isRegister){
   notice.textContent='请设置 6–128 位的独立密码，请勿输入邮箱本身的密码。'
   notice.hidden=false
 }else if(isReset){
   notice.textContent='重置完成后，其他已登录设备将自动退出。'
   notice.hidden=false
 }else if(isLogin&&method==='code'){
   notice.textContent='验证码 5 分钟内有效，仅可使用一次。'
   notice.hidden=false
 }else{
   notice.hidden=true
 }

 passwordInput.value=''
 againInput.value=''
 pin.value=''
 showPassword=false
 syncPasswordVisibility()
 error.textContent=''
 submit.textContent=isRegister?'注册并登录':isReset?'重置密码并登录':method==='code'?'验证码登录':'邮箱登录'
 message(requestId&&needsCode?'已发送验证码，请查收邮件。5 分钟内有效。':'')
 cooldown()
}
loginTab.onclick=()=>showView('login',method)
registerTab.onclick=()=>showView('register')
passwordMethod.onclick=()=>showView('login','password')
codeMethod.onclick=()=>showView('login','code')
get('reset').onclick=()=>showView('reset')
get('backToLogin').onclick=()=>showView('login','password')

emailInput.oninput=()=>{
 requestId=''
 waitUntil=0
 clearInterval(countdown)
 pin.value=''
 error.textContent=''
 cooldown()
}

async function post(route,data){
 const r=await fetch('/v1/auth/'+route,{
   method:'POST',
   headers:{'content-type':'application/json'},
   body:JSON.stringify(data),
   credentials:'omit',
   redirect:'error',
   cache:'no-store',
   signal:AbortSignal.timeout(24000)
 })
 const payload=await r.json().catch(()=>null)
 if(!r.ok)throw Error(authErrorText(payload?.error,r.status))
 return payload
}
const webStore=()=>{try{return typeof localStorage!=='undefined'?localStorage:null}catch{return null}}
const tabStore=()=>{try{return typeof sessionStorage!=='undefined'?sessionStorage:null}catch{return null}}
function enter({token,space,hint}){
 if(!/^tfw_[0-9a-f]{64}$/.test(token)||!/^[0-9a-f]{64}$/.test(space))throw Error('登录响应异常，请重试。')
 const store=webStore()||tabStore()
 store?.setItem('tf.email.session',token)
 store?.setItem('tf.email.space',space)
 if(hint)store?.setItem('tf.email.hint',hint)
 else store?.removeItem('tf.email.hint')
 const tab=tabStore()
 if(tab&&tab!==store){
   tab.removeItem('tf.email.session')
   tab.removeItem('tf.email.space')
   tab.removeItem('tf.email.hint')
 }
 finished=true
 clearInterval(countdown)
 location.replace('/app')
}
async function run(fn){
 if(locked||finished)return
 busy(true);error.textContent=''
 try{await fn()}
 catch(e){error.textContent=e?.message||'连接失败，请稍后重试。'}
 finally{
   if(auth)await sdk.signOut(auth).catch(()=>{})
   busy(false)
 }
}
async function sendOtp(){
 const email=address()
 if(!validEmailAddress(email)){
   error.textContent='请输入有效的邮箱地址。'
   emailInput.focus()
   return
 }
 if(!mailEnabled){
   error.textContent='邮箱验证码服务尚未启用，请联系维护者完成发信配置。'
   return
 }
 const purpose=mode==='register'?'register':mode==='reset'?'reset':'login'
 await run(async()=>{
   const sent=await post('email-send',{email,purpose,client:'web'})
   if(!sent?.requestId)throw Error('验证码发送失败，请重试。')
   requestId=sent.requestId
   waitUntil=Date.now()+60000
   clearInterval(countdown)
   countdown=setInterval(cooldown,1000)
   pin.value=''
   message('已发送验证码，请查收收件箱或垃圾邮件。5 分钟内有效。')
 })
 if(requestId)pin.focus()
}
mailButton.onclick=()=>sendOtp()

form.onsubmit=e=>{
 e.preventDefault()
 if(locked||finished||admin)return
 const email=address()
 if(!validEmailAddress(email)){
   error.textContent='请输入有效的邮箱地址。'
   emailInput.focus()
   return
 }
 const isLogin=mode==='login'
 const isRegister=mode==='register'
 const isReset=mode==='reset'
 const needsPassword=!isLogin||method==='password'
 const needsCode=isRegister||isReset||(isLogin&&method==='code')
 const pw=passwordInput.value

 if(needsPassword){
   if(Array.from(pw).length<6||pw.length>128||!pw.trim()){
     error.textContent='请设置 6 至 128 位的非空密码。'
     passwordInput.focus()
     return
   }
   if((isRegister||isReset)&&pw!==againInput.value){
     error.textContent='两次输入的密码不一致。'
     againInput.focus()
     return
   }
 }
 if(needsCode){
   if(!mailEnabled){
     error.textContent='邮箱验证码服务尚未启用，请联系维护者完成发信配置。'
     return
   }
   if(!requestId){
     error.textContent='请先点击「获取验证码」并输入收到的 6 位数字。'
     mailButton.focus()
     return
   }
   const code=pin.value.trim()
   if(!/^\d{6}$/.test(code)){
     error.textContent='请输入 6 位数字验证码。'
     pin.focus()
     return
   }
 }
 void run(async()=>{
   const code=pin.value.trim()
   if(isLogin&&method==='password'){
     const cred=await emailCredential(email,pw)
     passwordInput.value=''
     enter(await post('login',{...cred,client:'web'}))
     return
   }
   if(isLogin&&method==='code'){
     pin.value=''
     enter(await post('email-login',{email,code,requestId,client:'web'}))
     return
   }
   const cred=await emailCredential(email,pw)
   passwordInput.value=''
   againInput.value=''
   pin.value=''
   const route=isRegister?'register':'email-reset'
   enter(await post(route,{...cred,code,requestId,client:'web'}))
 })
}

async function openReport({snapshot,layout}){
 if(!layout||!snapshot?.ranges)throw Error('报表尚未就绪，请重试。')
 const doc=new DOMParser().parseFromString(layout,'text/html')
 doc.getElementById('snapshot').textContent=JSON.stringify(snapshot)
 document.head.replaceChildren(...doc.head.childNodes)
 document.body.replaceChildren(...doc.body.childNodes)
 const leave=()=>location.replace('/?admin')
 document.getElementById('leave').onclick=leave
 window.addEventListener('pagehide',()=>document.body.replaceChildren(),{once:true})
 window.addEventListener('pageshow',e=>{if(e.persisted)leave()})
 setTimeout(leave,15*60000)
 await import('/ops.js')
}
ownerForm.onsubmit=e=>{
 e.preventDefault()
 if(!admin)return
 void run(async()=>{
   await post('admin-link',{email:get('ownerAddress').value.trim()})
   message('如邮箱与预留地址一致，请查收登录邮件。两分钟后可重新申请。')
   get('ownerAddress').value=''
 })
}
google.onclick=()=>run(async()=>{
 if(!admin||!auth)return
 const {user}=await sdk.signInWithPopup(auth,new sdk.GoogleAuthProvider())
 if(!user?.emailVerified)throw Error('请使用已验证的管理员账号。')
 const token=await user.getIdToken(true)
 const result=await post('admin',{token})
 await sdk.signOut(auth)
 return openReport(result)
})

async function init(){
 if(!admin){
   const store=webStore()||tabStore()
   const savedToken=store?.getItem?.('tf.email.session')||tabStore()?.getItem?.('tf.email.session')||''
   const savedSpace=store?.getItem?.('tf.email.space')||tabStore()?.getItem?.('tf.email.space')||''
   if(/^tfw_[0-9a-f]{64}$/.test(savedToken)&&/^[0-9a-f]{64}$/.test(savedSpace)){
     finished=true
     location.replace('/app')
     return
   }
 }
 const cfg=await (await fetch('/v1/config'+(admin?'?admin=1':''),{cache:'no-store'})).json()
 if(admin){
   if(!cfg.firebase)throw Error('admin_disabled')
   get('heading').textContent=document.title='登录运营后台'
   get('subtitle').textContent='仅限项目所有者查看统计与用量。'
   if(codeParam&&nonce){
     message('正在验证一次性链接…')
     try{return await openReport(await post('admin',{code:codeParam,nonce}))}
     catch{error.textContent='登录链接不可用或已过期，请申请新链接。'}
   }
   ownerForm.hidden=false
   message('请通过预留邮箱登录。')
   const {initializeApp}=await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js')
   sdk=await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js')
   auth=sdk.getAuth(initializeApp(cfg.firebase))
   await sdk.setPersistence(auth,sdk.inMemoryPersistence)
   auth.languageCode='zh-CN'
   google.hidden=false
   return
 }
 mailEnabled=!!cfg.mailCode
 ready=true
 showView('login','password')
 const tab=tabStore(),reason=tab?.getItem?.('tf.signedOutReason')
 if(reason){tab.removeItem?.('tf.signedOutReason');message(reason)}
}
init().catch(()=>{message('登录服务尚未就绪或连接失败，请稍后重试。')})

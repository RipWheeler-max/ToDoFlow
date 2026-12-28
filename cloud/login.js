import {emailCredential} from './email.mjs'
const get=id=>document.getElementById(id)
const form=get('emailLogin'),submit=get('submit'),error=get('error'),change=get('change'),google=get('google'),info=get('info')
const params=new URLSearchParams(location.search)
const admin=params.has('admin')
const nonce=params.get('admin')
const code=params.get('mode')==='signIn'?params.get('oobCode'):null
if(params.has('oobCode'))history.replaceState(null,'',admin?'/?admin':'/')
const ownerForm=get('ownerLogin'),requestOwner=get('requestOwner')
const android=location.pathname==='/android/login'
const returning=location.pathname==='/android/return'
const challenge=(android?/^#android=([a-f0-9]{64})$/:/^#pair=([a-f0-9]{64})$/).exec(location.hash)?.[1]
const pairCode=challenge?.slice(0,6).toUpperCase()
const address=()=>get('email').value.trim()
let sdk,auth,legacy=false,codeEnabled=false,ready=false,mode='password'
let requestId='',waitUntil=0,countdown,locked=false,finished=false
let pending=null,verificationTimer,resendAt=0,resendTimer
const mailButton=get('sendCode'),mailMode=get('mailMode'),pin=get('mailPin')
const verification=get('verification'),resend=get('resend')
const hint=()=>android?'验证后请返回这台手机上的 ToDoFlow。':challenge?'设备核对码 '+pairCode+' · 请勿授权陌生设备。':''
function cooldown(){
 const left=Math.ceil((waitUntil-Date.now())/1000)
 mailButton.disabled=locked||left>0
 mailButton.textContent=left>0?left+' 秒后重发':requestId?'重新发送':'获取验证码'
 if(left<=0)clearInterval(countdown)
}
function resendState(){
 const left=Math.ceil((resendAt-Date.now())/1000)
 resend.disabled=locked||left>0
 resend.textContent=left>0?left+' 秒后可重发':'重新发送验证邮件'
 if(left<=0)clearInterval(resendTimer)
}
const busy=b=>{
 locked=b
 for(const el of [google,submit,change,requestOwner,get('loginTab'),get('reset'),get('email'),pin,
                  get('password'),get('again'),mailMode,get('verified'),get('backLogin')])el.disabled=b
 cooldown()
 resendState()
}
const approval=()=>android||!challenge||confirm('请在你本人打开的 ToDoFlow 中核对 '+pairCode+'。代码相同才允许该设备读写整份清单。')
function showMode(next){
 if(finished||admin||pending||next==='code'&&!codeEnabled||next!=='code'&&!ready)return
 mode=next
 const mail=mode==='code',create=mode==='register'
 form.hidden=false
 get('heading').textContent=create?'注册云清单':'登录云清单'
 get('emailTabs').hidden=!ready
 get('loginTab').setAttribute('aria-pressed',String(!create))
 change.setAttribute('aria-pressed',String(create))
 google.hidden=get('gHint').hidden=!auth
 get('mailField').hidden=!mail
 get('passField').hidden=mail
 get('password').required=!mail
 get('password').autocomplete=create?'new-password':'current-password'
 get('confirm').hidden=get('notice').hidden=get('emailHint').hidden=!create
 get('again').required=create
 get('password').value=get('again').value=pin.value=error.textContent=''
 pin.required=mail&&!!requestId
 get('other').hidden=create
 get('reset').hidden=mail||create||!auth
 mailMode.hidden=!ready||!codeEnabled||create
 mailMode.textContent=mail?'使用密码登录':'使用邮箱验证码'
 submit.textContent=mail?'验证码登录':create?'注册账号':'邮箱登录'
 info.textContent=legacy?'旧测试服务，邮箱未验证，不支持找回。':
   mail?(requestId?'已发送验证码，请查收邮件。5 分钟内有效。':'首次登录将自动创建账号。验证码 5 分钟内有效。'):
   create?'使用能收到邮件的地址注册。':hint()
 info.hidden=!info.textContent
}
function message(text){info.textContent=text;info.hidden=!text}
get('loginTab').onclick=()=>showMode(codeEnabled?'code':'password')
change.onclick=()=>showMode('register')
mailMode.onclick=()=>showMode(mode==='code'?'password':'code')
get('email').oninput=()=>{
 requestId='';pin.value='';pin.required=false
 error.textContent=''
 if(mode==='code')message('首次登录将自动创建账号。验证码 5 分钟内有效。')
}
async function send(){
 if(mode!=='code'||mailButton.disabled||!get('email').reportValidity())return
 await run(async()=>{
  const sent=await post('mail-send',{email:address(),challenge,android})
  requestId=sent.requestId
  waitUntil=Date.now()+60000
  clearInterval(countdown);countdown=setInterval(cooldown,1000)
  pin.required=true;pin.value=''
  message('已发送验证码，请查收邮件。5 分钟内有效。')
 })
 if(requestId)pin.focus()
}
mailButton.onclick=send
async function post(route,data){
 const r=await fetch('/v1/auth/'+route,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data),credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(24000)})
 if(!r.ok&&route==='mail-verify'&&r.status===401)throw Error('验证码错误、过期或已使用，请检查后重试。')
 if(!r.ok&&r.status===409)throw Error('本次已授权，请返回应用。')
 if(!r.ok)throw Error(r.status===403?'没有访问权限。':r.status===429?'操作频繁，请稍后再试。':r.status===401?'请完成邮箱验证后重新登录。':'服务暂不可用，请重试。')
 return r.json()
}
function enter({token,space}){
 if(!/^tfw_[0-9a-f]{64}$/.test(token)||!/^[0-9a-f]{64}$/.test(space))throw Error()
 sessionStorage.setItem('tf.email.session',token)
 sessionStorage.setItem('tf.email.space',space)
 location.replace('/app')
}
function explain(e){
 const messages={
  'auth/popup-closed-by-user':'已取消 Google 登录。',
  'auth/popup-blocked':'请允许此网站打开 Google 登录窗口。',
  'auth/unauthorized-domain':'当前域名尚未获授权。',
  'auth/invalid-email':'请输入有效的邮箱地址。',
  'auth/weak-password':'请设置更长的 ToDoFlow 密码。',
  'auth/too-many-requests':'尝试次数过多，请稍后再试。',
  'auth/network-request-failed':'网络连接失败，请检查网络后重试。',
  'auth/operation-not-allowed':'此登录方式尚未启用，请尝试其他方式。',
  'auth/account-exists-with-different-credential':'请使用原先的登录方式进入已有账号。',
  'auth/email-already-in-use':'无法重复注册。请尝试邮箱登录、找回密码，或使用原来的 Google 账号。'
 }
 if(['auth/invalid-credential','auth/wrong-password','auth/user-not-found'].includes(e.code))
   return '请检查邮箱和密码，或使用原来的 Google 账号登录。'
 return messages[e.code]||(e.code?'登录未完成，请检查账号或稍后重试。':e.message?.match(/^[\u4e00-\u9fa5]/)?e.message:'连接失败，请稍后重试。')
}
async function run(fn){
 if(locked||finished)return
 busy(true);error.textContent=''
 try{await fn()}catch(e){error.textContent=explain(e)}
 finally{
  if(pending&&Date.now()-pending.started>=5*60000)backToLogin('验证后请重新登录。已注册的邮箱无需重复注册。')
  if(auth&&!pending)await sdk.signOut(auth).catch(()=>{})
  if(get('password')){busy(false);get('password').value=get('again').value=''}
 }
}
function leaveVerification(){
 pending=null
 clearInterval(resendTimer);clearTimeout(verificationTimer)
 verification.hidden=true
 get('sentTo').textContent=''
}
async function deliverVerification(){
 if(!pending||Date.now()<resendAt)return
 message('正在发送验证邮件…')
 try{await sdk.sendEmailVerification(pending.user)}
 catch(e){message('邮件发送未完成。可以稍后重发，或返回登录。');throw e}
 if(!pending)return
 resendAt=Date.now()+60000
 clearInterval(resendTimer);resendTimer=setInterval(resendState,1000)
 message('验证邮件已发送。请保留本页。')
}
function backToLogin(notice){
 leaveVerification()
 showMode('password')
 if(notice)message(notice)
}
async function waitForVerification(user){
 const register=mode==='register'
 pending={user,started:Date.now()}
 get('heading').textContent='验证邮箱'
 get('sentTo').textContent=user.email||address()
 google.hidden=get('gHint').hidden=form.hidden=get('other').hidden=get('emailTabs').hidden=true
 verification.hidden=false
 resendAt=0
 // Only keep the signed-in Firebase user in memory while this tab is open.
 // The server enforces a separate five-minute recent-auth check for device grants.
 verificationTimer=setTimeout(()=>{
   if(pending&&!locked)void run(()=>backToLogin('验证后请重新登录。已注册的邮箱无需重复注册。'))
 },5*60000)
 if(register){await deliverVerification()}
 else message('该邮箱还未完成验证。请打开之前的邮件，或点击重新发送。')
}
get('resend').onclick=()=>run(deliverVerification)
get('backLogin').onclick=()=>run(()=>backToLogin())
get('verified').onclick=()=>run(async()=>{
 if(!pending)return
 if(Date.now()-pending.started>=5*60000)return backToLogin('请使用已验证的邮箱和 ToDoFlow 密码重新登录。')
 const {user}=pending
 await user.reload()
 if(!user.emailVerified)throw Error('暂未确认邮箱，请先打开邮件中的验证链接。')
 await finish(user)
})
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
async function finish(user){
 if(!user.emailVerified){
   if(admin)throw Error('请使用已验证的管理员账号。')
   return waitForVerification(user)
 }
 if(!approval())return
 if(pending&&Date.now()-pending.started>=5*60000)return backToLogin('请使用已验证的邮箱和 ToDoFlow 密码重新登录。')
 const token=await user.getIdToken(true)
 if(admin){
   const result=await post('admin',{token})
   await sdk.signOut(auth)
   return openReport(result)
 }
 const result=await post(android?'android-login':'firebase',{token,challenge})
 if(android)await sdk.signOut(auth).catch(()=>{})
 complete(result)
}
function complete(result){
 if(android){
   if(!/^[a-f0-9]{64}$/.test(result.ticket))throw Error('未收到登录票据，请重试。')
   leaveVerification()
   finished=true;clearInterval(countdown)
   showReturn(result.ticket)
   location.replace('/android/return#'+result.ticket)
   return
 }
 if(!challenge){enter(result);leaveVerification();finished=true;return}
 if(!result.approved)throw Error('授权未完成，请重试。')
 leaveVerification()
 finished=true;clearInterval(countdown)
 mailMode.hidden=true
 history.replaceState(null,'','/')
 form.hidden=google.hidden=get('other').hidden=get('emailTabs').hidden=get('gHint').hidden=true
 get('heading').textContent='登录成功'
 get('subtitle').hidden=true
 message('已授权，请在 3 分钟内切回 ToDoFlow。可以关闭此页面。')
}
google.onclick=()=>run(async()=>finish((await sdk.signInWithPopup(auth,new sdk.GoogleAuthProvider())).user))
get('reset').onclick=()=>run(async()=>{
 if(!address()||!get('email').reportValidity())throw Error('请先输入邮箱地址。')
 try{await sdk.sendPasswordResetEmail(auth,address())}catch(e){if(e.code!=='auth/user-not-found')throw e}
 message('如邮箱已注册，请查收重置密码邮件。')
})
form.onsubmit=e=>{
 e.preventDefault()
 if(locked||finished||pending||admin)return
 if(mode==='code'){
  if(!requestId){void send();return}
  if(!approval())return
  void run(async()=>{
   const code=pin.value.trim()
   pin.value=''
   complete(await post('mail-verify',{email:address(),code,requestId,challenge,android}))
  })
  return
 }
 void run(async()=>{
   const create=mode==='register'
   const pw=get('password').value
   if(create&&(!pw.trim()||Array.from(pw).length<6))throw Error('请设置至少 6 位的非空密码。')
   if(create&&pw!==get('again').value)throw Error('两次输入的密码不一致。')
   if(legacy)return enter(await post(create?'register':'login',{...await emailCredential(address(),pw),client:'web'}))
   const fn=create?sdk.createUserWithEmailAndPassword:sdk.signInWithEmailAndPassword
   await finish((await fn(auth,address(),pw)).user)
 })
}
function showReturn(ticket){
 if(!/^[a-f0-9]{64}$/.test(ticket))throw Error()
 form.hidden=google.hidden=get('other').hidden=get('gHint').hidden=get('emailTabs').hidden=true
 get('heading').textContent='返回 ToDoFlow'
 get('subtitle').textContent='账号已验证，请在这台手机上完成登录。'
 message('如果没有自动跳转，请在 3 分钟内点下方按钮。')
 const link=get('openApp')
 link.href='intent://'+location.host+'/android/return#Intent;scheme=https;package=local.todoflow.next;S.ticket='+ticket+';end'
 link.hidden=false
}
async function init(){
 if(android||returning){
   if(location.search||location.origin!=='https://'+location.host)throw Error()
   if(returning){
     const ticket=location.hash.slice(1)
     history.replaceState(null,'','/android/return')
     return showReturn(ticket)
   }
   if(!challenge)throw Error()
   get('heading').textContent='登录 ToDoFlow'
   get('subtitle').textContent='登录后会合并这台手机和账号里的清单。'
 }
 const cfg=await (await fetch('/v1/config',{cache:'no-store'})).json()
 if((admin&&challenge)||(location.hash.startsWith('#pair')&&!challenge))throw Error()
 if(admin){
   if(!cfg.firebase)throw Error()
   get('heading').textContent=document.title='登录运营后台'
   get('subtitle').textContent='仅限项目所有者查看统计与用量。'
   if(code&&nonce){
     info.textContent='正在验证一次性链接…'
     try{return await openReport(await post('admin',{code,nonce}))}
     catch{error.textContent='登录链接不可用或已过期，请申请新链接。'}
   }
   ownerForm.hidden=false
   info.textContent='请通过预留邮箱登录。'
 }
 get('recover').hidden=!cfg.sites
 if(cfg.firebase){
   codeEnabled=!!cfg.mailCode&&!admin
   if(codeEnabled){
     get('mailPrivacy').hidden=false
     showMode('code')
   }
   const {initializeApp}=await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js')
   sdk=await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js')
   auth=sdk.getAuth(initializeApp(cfg.firebase))
   await sdk.setPersistence(auth,sdk.inMemoryPersistence)
   auth.languageCode='zh-CN'
   if(finished)return
   ready=true
   if(admin){google.hidden=false;return}
   if(codeEnabled){
     // Do not reset a code that was requested or typed while the SDK was loading.
     google.hidden=get('gHint').hidden=get('emailTabs').hidden=mailMode.hidden=false
     return
   }
 }else if(cfg.legacy&&!admin&&!challenge){legacy=true;ready=true}
 else throw Error()
 showMode('password')
}
init().catch(()=>{if(!codeEnabled&&(!admin||ownerForm.hidden))message('验证服务尚未就绪或连接失败，请稍后重试。离线清单可继续使用。')})

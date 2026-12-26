import {emailCredential} from './email.mjs'
const get=id=>document.getElementById(id)
const form=get('emailLogin'),submit=get('submit'),error=get('error'),change=get('change'),google=get('google'),info=get('info')
const admin=location.search==='?admin'
const challenge=/^#pair=([a-f0-9]{64})$/.exec(location.hash)?.[1]
const address=()=>get('email').value.trim()
let sdk,auth,create=false,legacy=false
let mail=false,requestId='',waitUntil=0,countdown,locked=false,finished=false
const mailButton=get('sendCode'),mailMode=get('mailMode'),pin=get('mailPin')
function cooldown(){
 const left=Math.ceil((waitUntil-Date.now())/1000)
 mailButton.disabled=locked||left>0
 mailButton.textContent=left>0?left+' 秒后重发':requestId?'重新发送':'获取验证码'
 if(left<=0)clearInterval(countdown)
}
const busy=b=>{
 locked=b
 for(const el of [google,submit,change,get('reset'),get('email'),pin,mailMode])el.disabled=b
 cooldown()
}
const approval=()=>!challenge||confirm('允许刚刚发起登录的 ToDoFlow 应用读写你的云清单吗？如果你是通过他人发送的链接打开此页，请取消。')
function showMail(value){
 if(create)toggle()
 mail=value
 get('mailField').hidden=!mail
 get('passField').hidden=mail
 get('password').required=!mail
 get('password').value=pin.value=error.textContent=''
 pin.required=mail&&!!requestId
 get('other').hidden=mail
 mailMode.textContent=mail?'使用密码登录':'使用邮箱验证码'
 submit.textContent=mail?'验证码登录':'邮箱登录'
 info.textContent=mail?'首次登录将自动创建账号。验证码 5 分钟内有效。':'输入 ToDoFlow 密码登录。'
}
mailMode.onclick=()=>showMail(!mail)
get('email').oninput=()=>{
 requestId='';pin.value='';pin.required=false
 error.textContent=''
}
async function send(){
 if(!mail||mailButton.disabled||!get('email').reportValidity())return
 await run(async()=>{
  const sent=await post('mail-send',{email:address(),challenge})
  requestId=sent.requestId
  waitUntil=Date.now()+60000
  clearInterval(countdown);countdown=setInterval(cooldown,1000)
  pin.required=true;pin.value=''
  info.textContent='已发送验证码，请查收邮件。5 分钟内有效。'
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
async function run(fn){
 if(locked||finished)return
 busy(true);error.textContent=''
 try{await fn()}catch(e){
   error.textContent=e.code==='auth/popup-closed-by-user'?'已取消登录。':e.code==='auth/popup-blocked'?'请允许此网站打开 Google 登录窗口。':e.code==='auth/unauthorized-domain'?'当前域名尚未获授权。':e.code?'登录未完成，请检查账号或稍后重试。':e.message?.match(/^[\u4e00-\u9fa5]/)?e.message:'连接失败，请稍后重试。'
 }finally{if(auth)await sdk.signOut(auth).catch(()=>{});if(get('password')){busy(false);get('password').value=get('again').value=''}}
}
async function finish(user){
 if(!user.emailVerified){
   await sdk.sendEmailVerification(user)
   info.textContent='已发送验证邮件。完成验证后，请返回这里重新登录。'
   if(create)toggle()
   return
 }
 if(!approval())return
 const token=await user.getIdToken(true)
 if(admin){
   const {snapshot,layout}=await post('admin',{token})
   await sdk.signOut(auth)
   const doc=new DOMParser().parseFromString(layout,'text/html')
   doc.getElementById('snapshot').textContent=JSON.stringify(snapshot)
   document.head.replaceChildren(...doc.head.childNodes)
   document.body.replaceChildren(...doc.body.childNodes)
   const leave=()=>location.replace('/')
   document.getElementById('leave').onclick=leave
   window.addEventListener('pagehide',()=>document.body.replaceChildren(),{once:true})
   window.addEventListener('pageshow',e=>{if(e.persisted)leave()})
   setTimeout(leave,15*60000)
   await import('/ops.js')
   return
 }
 complete(await post('firebase',{token,challenge}))
}
function complete(result){
 if(!challenge)return enter(result)
 if(!result.approved)throw Error('授权未完成，请重试。')
 finished=true;clearInterval(countdown)
 mailMode.hidden=true
 history.replaceState(null,'','/')
 form.hidden=google.hidden=get('other').hidden=true
 info.textContent='已授权，请在 3 分钟内切回 ToDoFlow。可以关闭此页面。'
}
function toggle(){
 create=!create;get('heading').textContent=create?'注册云清单':'登录云清单'
 get('confirm').hidden=!create;get('again').required=create
 get('password').autocomplete=create?'new-password':'current-password'
 get('password').value=get('again').value=error.textContent=''
 get('notice').hidden=!create
 submit.textContent=create?'注册账号':'邮箱登录'
 change.textContent=create?'已有账号，返回登录':'第一次使用？注册账号'
}
change.onclick=toggle
google.onclick=()=>run(async()=>finish((await sdk.signInWithPopup(auth,new sdk.GoogleAuthProvider())).user))
get('reset').onclick=()=>run(async()=>{
 if(!address()||!get('email').reportValidity())throw Error('请先输入邮箱地址。')
 try{await sdk.sendPasswordResetEmail(auth,address())}catch(e){if(e.code!=='auth/user-not-found')throw e}
 info.textContent='如邮箱已注册，请查收重置密码邮件。'
})
form.onsubmit=e=>{
 e.preventDefault()
 if(mail){
  if(!requestId){void send();return}
  if(!approval())return
  void run(async()=>{
   const code=pin.value.trim()
   pin.value=''
   complete(await post('mail-verify',{email:address(),code,requestId,challenge}))
  })
  return
 }
 void run(async()=>{
   const pw=get('password').value
   if(create&&(!pw.trim()||Array.from(pw).length<6))throw Error('请设置至少 6 位的非空密码。')
   if(create&&pw!==get('again').value)throw Error('两次输入的密码不一致。')
   if(legacy)return enter(await post(create?'register':'login',{...await emailCredential(address(),pw),client:'web'}))
   const fn=create?sdk.createUserWithEmailAndPassword:sdk.signInWithEmailAndPassword
   await finish((await fn(auth,address(),pw)).user)
 })
}
async function init(){
 const cfg=await (await fetch('/v1/config',{cache:'no-store'})).json()
 if((admin&&challenge)||(location.hash.startsWith('#pair')&&!challenge))throw Error()
 if(admin)get('heading').textContent='登录运营后台'
 if(cfg.firebase){
   if(cfg.mailCode&&!admin){
     form.hidden=mailMode.hidden=get('mailPrivacy').hidden=false
     showMail(true)
     // The numeric code path works even when the provider's browser SDK cannot load.
     mailMode.hidden=true
   }
   const {initializeApp}=await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js')
   sdk=await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js')
   auth=sdk.getAuth(initializeApp(cfg.firebase))
   await sdk.setPersistence(auth,sdk.inMemoryPersistence)
   auth.languageCode='zh-CN'
   if(finished)return
   google.hidden=false;get('reset').hidden=false
   if(mail){mailMode.hidden=false;return}
   info.textContent=admin?'仅限项目所有者使用 Google 登录。':challenge?'仅授权你刚刚打开的 ToDoFlow 应用。':'首次邮箱登录请先完成验证。'
 }else if(cfg.legacy&&!admin&&!challenge){legacy=true;info.textContent='旧测试服务，邮箱未验证，不支持找回。'}
 else throw Error()
 get('recover').hidden=!cfg.sites
 form.hidden=get('other').hidden=admin
}
init().catch(()=>{if(!mail)info.textContent='验证服务尚未就绪或连接失败，请稍后重试。离线清单可继续使用。'})

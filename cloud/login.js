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
let sdk,auth,create=false,legacy=false
const busy=b=>{for(const el of [google,submit,change,get('reset'),requestOwner])el.disabled=b}
async function post(route,data){
 const r=await fetch('/v1/auth/'+route,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data),credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(24000)})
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
 if(submit.disabled)return
 busy(true);error.textContent=''
 try{await fn()}catch(e){
   error.textContent=e.code==='auth/popup-closed-by-user'?'已取消登录。':e.code==='auth/unauthorized-domain'?'当前域名尚未获授权。':e.code?'登录未完成，请检查账号或稍后重试。':e.message?.match(/^[\u4e00-\u9fa5]/)?e.message:'连接失败，请稍后重试。'
 }finally{if(auth)await sdk.signOut(auth).catch(()=>{});if(get('password')){busy(false);get('password').value=get('again').value=''}}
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
   info.textContent='如邮箱与预留地址一致，请查收登录邮件。两分钟后可重新申请。'
   get('ownerAddress').value=''
 })
}
async function finish(user){
 if(!user.emailVerified){
   await sdk.sendEmailVerification(user)
   info.textContent='已发送验证邮件。完成验证后，请返回这里重新登录。'
   if(create)toggle()
   return
 }
 if(!android&&challenge&&!confirm('请在你本人打开的 ToDoFlow 中核对 '+pairCode+'。代码相同才允许该设备读写整份清单。'))return
 const token=await user.getIdToken(true)
 if(admin){
   const result=await post('admin',{token})
   await sdk.signOut(auth)
   return openReport(result)
 }
 if(android){
   const {ticket}=await post('android-login',{token,challenge})
   if(!/^[a-f0-9]{64}$/.test(ticket))throw Error()
   await sdk.signOut(auth).catch(()=>{})
   showReturn(ticket)
   location.replace('/android/return#'+ticket)
   return
 }
 const result=await post('firebase',{token,challenge})
 if(!challenge)return enter(result)
 history.replaceState(null,'','/')
 form.hidden=google.hidden=get('other').hidden=true
 info.textContent='已授权。请在 3 分钟内返回 ToDoFlow，完成同步。'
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
 void run(async()=>{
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
 form.hidden=google.hidden=get('other').hidden=true
 get('heading').textContent='返回 ToDoFlow'
 get('intro').textContent='账号已验证，请在这台手机上完成登录。'
 info.textContent='如果没有自动跳转，请在 3 分钟内点下方按钮。'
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
   get('intro').textContent='登录后会合并这台手机和账号里的清单。'
 }
 const cfg=await (await fetch('/v1/config',{cache:'no-store'})).json()
 if((admin&&challenge)||(location.hash.startsWith('#pair')&&!challenge))throw Error()
 if(admin){
   if(!cfg.firebase)throw Error()
   get('heading').textContent=document.title='登录运营后台'
   get('intro').textContent='仅限项目所有者查看统计与用量。'
   if(code&&nonce){
     info.textContent='正在验证一次性链接…'
     try{return await openReport(await post('admin',{code,nonce}))}
     catch{error.textContent='登录链接不可用或已过期，请申请新链接。'}
   }
   ownerForm.hidden=false
   info.textContent='请通过预留邮箱登录。'
 }
 if(cfg.firebase){
   const {initializeApp}=await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js')
   sdk=await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js')
   auth=sdk.getAuth(initializeApp(cfg.firebase))
   await sdk.setPersistence(auth,sdk.inMemoryPersistence)
   auth.languageCode='zh-CN'
   google.hidden=false;get('reset').hidden=false
   if(android)info.textContent='选择登录方式，完成后返回应用。'
   else if(!admin)info.textContent=challenge?'设备核对码 '+pairCode+' · 请勿授权陌生设备。':'首次邮箱登录请先完成验证。'
 }else if(cfg.legacy&&!admin&&!challenge){legacy=true;info.textContent='旧测试服务，邮箱未验证，不支持找回。'}
 else throw Error()
 get('recover').hidden=!cfg.sites
 form.hidden=get('other').hidden=admin
}
init().catch(()=>{info.textContent=admin&&!ownerForm.hidden?'请通过预留邮箱登录。':'验证服务尚未就绪或连接失败，请稍后重试。离线清单可继续使用。'})

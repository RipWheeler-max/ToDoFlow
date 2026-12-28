import {useEffect,useRef,useState,type FormEvent} from 'react'
import {ChevronDown} from 'lucide-react'
import {cloudEndpoint,validKey} from './devices.ts'
import {connect,openCloud,cloudAction,androidApp,mac,connectMerged} from './io.ts'
import {emailCredential,normalizeEmail,validEmailAddress,authErrorText} from './email.mjs'
import type {Conflict,Select} from './firstSync.ts'

type Prompt=Conflict&{answer:(choice:'local'|'cloud'|'cancel')=>void}
type Mode='login'|'register'|'reset'
type LoginMethod='password'|'code'

export function DeviceLogin({disabled}:{disabled:boolean}){
 const clientName=androidApp?'Android':mac?'Mac':'Windows'
 const [mode,setMode]=useState<Mode>('login')
 const [method,setMethod]=useState<LoginMethod>('password')
 const [email,setEmail]=useState('')
 const [password,setPassword]=useState('')
 const [again,setAgain]=useState('')
 const [pin,setPin]=useState('')
 const [requestId,setRequestId]=useState('')
 const [cooldown,setCooldown]=useState(0)
 const [mailEnabled,setMailEnabled]=useState<boolean|null>(null)
 const [key,setKey]=useState('')
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const [notice,setNotice]=useState('')
 const [prompt,ask]=useState<Prompt|null>(null)
 const pending=useRef<Prompt|null>(null)
 const working=useRef(false)
 const blocked=useRef(disabled)
 const active=useRef(true)
 const feedback=useRef<HTMLParagraphElement>(null)
 blocked.current=disabled

 useEffect(()=>{if(error)feedback.current?.scrollIntoView({block:'center'})},[error])
 useEffect(()=>{
   active.current=true
   cloudAction('config').then(res=>{
     if(!active.current)return
     if(res.status===200&&res.data&&typeof res.data.mailCode==='boolean')setMailEnabled(res.data.mailCode)
     else setMailEnabled(null)
   }).catch(()=>{if(active.current)setMailEnabled(null)})
   return()=>{active.current=false;setPassword('');setAgain('');setPin('');pending.current?.answer('cancel')}
 },[])
 useEffect(()=>{
   if(cooldown<=0)return
   const timer=window.setTimeout(()=>setCooldown(c=>Math.max(0,c-1)),1000)
   return()=>clearTimeout(timer)
 },[cooldown])

 function switchView(nextMode:Mode,nextMethod:LoginMethod=method){
   if(working.current)return
   if(nextMode!==mode){setRequestId('');setCooldown(0);setPin('')}
   setMode(nextMode);setMethod(nextMethod)
   setPassword('');setAgain('');setPin('');setError('');setNotice('')
 }
 function onEmailChange(value:string){
   setEmail(value)
   setRequestId('');setCooldown(0);setPin('');setError('')
 }

 const isLogin=mode==='login'
 const isRegister=mode==='register'
 const isReset=mode==='reset'
 const needsPassword=!isLogin||method==='password'
 const needsCode=isRegister||isReset||(isLogin&&method==='code')
 const needsConfirm=isRegister||isReset

 async function sendCode(){
   if(blocked.current||working.current||cooldown>0)return
   const address=normalizeEmail(email)
   if(!validEmailAddress(address)){setError('请输入有效的邮箱地址。');return}
   if(mailEnabled===false){setError('邮箱验证码服务尚未启用，请联系维护者完成发信配置。');return}
   setError('');setNotice('');setBusy(true);working.current=true
   try{
     const purpose=isRegister?'register':isReset?'reset':'login'
     const result=await cloudAction('email-send',JSON.stringify({email:address,purpose,client:clientName}))
     if(!active.current)return
     if(result.status===200&&typeof result.data?.requestId==='string'){
       setRequestId(result.data.requestId)
       setCooldown(60)
       setPin('')
       setMailEnabled(true)
       setNotice('已发送验证码，请查收收件箱或垃圾邮件。5 分钟内有效。')
       return
     }
     if(result.data?.error==='mail_disabled')setMailEnabled(false)
     setError(authErrorText(result.data?.error,result.status))
   }catch(e){
     if(active.current)setError(e instanceof Error?e.message:'无法连接登录服务，请检查网络后重试。')
   }finally{working.current=false;if(active.current)setBusy(false)}
 }

 async function connectWithGrant(grant:string,profileJson?:string){
   if(!active.current||blocked.current)return
   await connectMerged(grant,conflict=>new Promise(resolve=>{
     if(!active.current)return resolve('cancel')
     const p:Prompt={...conflict,answer(choice){pending.current=null;ask(null);resolve(choice)}}
     pending.current=p;ask(p)
   }),()=>active.current&&!blocked.current)
   if(androidApp&&active.current&&profileJson)androidApp.setProfile(grant,profileJson)
   if(active.current)location.reload()
 }

 async function submitForm(e:FormEvent){
   e.preventDefault()
   if(blocked.current||working.current)return
   const address=normalizeEmail(email)
   if(!validEmailAddress(address)){setError('请输入有效的邮箱地址。');return}
   if(needsPassword){
     if(Array.from(password).length<6||password.length>128||!password.trim()){setError('请设置 6 至 128 位的非空密码。');return}
     if(needsConfirm&&password!==again){setError('两次输入的密码不一致。');return}
   }
   if(needsCode){
     if(mailEnabled===false){setError('邮箱验证码服务尚未启用，请联系维护者完成发信配置。');return}
     if(!requestId){setError('请先点击「获取验证码」并输入收到的 6 位数字。');return}
     if(!/^\d{6}$/.test(pin.trim())){setError('请输入 6 位数字验证码。');return}
   }
   setError('');setNotice('');setBusy(true);working.current=true
   try{
     const code=pin.trim()
     let route:'login'|'email-login'|'register'|'email-reset'
     let payload:Record<string,string>
     if(isLogin&&method==='password'){
       const cred=await emailCredential(address,password)
       route='login';payload={...cred,client:clientName}
     }else if(isLogin&&method==='code'){
       route='email-login';payload={email:address,code,requestId,client:clientName}
     }else{
       const cred=await emailCredential(address,password)
       route=isRegister?'register':'email-reset'
       payload={...cred,code,requestId,client:clientName}
     }
     const result=await cloudAction(route,JSON.stringify(payload))
     if(!active.current)return
     if(result.status===200&&result.data?.token&&validKey(result.data.token)){
       setPassword('');setAgain('');setPin('')
       const profileJson=result.data.profile?JSON.stringify(result.data.profile):undefined
       await connectWithGrant(result.data.token,profileJson)
       return
     }
     if(result.data?.error==='mail_disabled')setMailEnabled(false)
     setError(authErrorText(result.data?.error,result.status))
   }catch(e){
     if(active.current)setError(e instanceof Error?e.message:'登录未完成，请稍后重试。')
   }finally{working.current=false;if(active.current)setBusy(false)}
 }

 async function connectManualKey(){
   if(blocked.current||working.current)return
   const token=key.trim()
   if(!validKey(token)){setError('请检查设备授权后重试');return}
   setError('');setBusy(true);working.current=true
   try{
     await connect([cloudEndpoint,token])
     if(active.current)location.reload()
   }catch(e){
     if(active.current)setError(e instanceof Error?e.message:String(e))
   }finally{working.current=false;if(active.current)setBusy(false)}
 }

 if(prompt)return <Compare prompt={prompt}/>

 return <form className="accountForm" onSubmit={e=>void submitForm(e)} noValidate>
   {!isReset&&<div className="segments" role="group" aria-label="账号操作">
     <button type="button" className={isLogin?'selected':''} disabled={disabled||busy} onClick={()=>switchView('login',method)}>邮箱登录</button>
     <button type="button" className={isRegister?'selected':''} disabled={disabled||busy} onClick={()=>switchView('register')}>邮箱注册</button>
   </div>}
   {isLogin&&<div className="authSubTabs" role="group" aria-label="登录方式">
     <button type="button" aria-pressed={method==='password'} disabled={disabled||busy} onClick={()=>switchView('login','password')}>密码登录</button>
     <button type="button" aria-pressed={method==='code'} disabled={disabled||busy} onClick={()=>switchView('login','code')}>验证码登录</button>
   </div>}
   <label>邮箱地址
     <input type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false}
       placeholder="name@example.com" maxLength={254} value={email}
       onChange={e=>onEmailChange(e.target.value)} disabled={disabled||busy} required/>
   </label>
   {isRegister&&<small>支持 QQ、163、Gmail、Outlook 和企业邮箱等可收信的地址。</small>}
   {needsPassword&&<label>{isRegister?'设置 ToDoFlow 密码':isReset?'设置新密码':'ToDoFlow 密码'}
     <input type="password" autoComplete={needsConfirm?'new-password':'current-password'}
       placeholder={needsConfirm?'请设置 6–128 位独立密码':'请输入 ToDoFlow 密码'}
       minLength={6} maxLength={128} value={password}
       onChange={e=>setPassword(e.target.value)} disabled={disabled||busy} required/>
   </label>}
   {needsConfirm&&<label>确认密码
     <input type="password" autoComplete="new-password" placeholder="再次输入密码"
       minLength={6} maxLength={128} value={again}
       onChange={e=>setAgain(e.target.value)} disabled={disabled||busy} required/>
   </label>}
   {needsCode&&<label>邮箱验证码
     <span className="mailRow">
       <input type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
         placeholder="6 位数字" value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,'').slice(0,6))}
         disabled={disabled||busy} required/>
       <button type="button" className="soft" disabled={disabled||busy||cooldown>0||mailEnabled===false} onClick={()=>void sendCode()}>
         {cooldown>0?cooldown+' 秒后重发':requestId?'重新发送':'获取验证码'}
       </button>
     </span>
   </label>}
   {needsCode&&mailEnabled===false&&<small className="authStatus">邮箱验证码服务尚未启用，请联系维护者完成发信配置。已注册账号仍可使用密码登录。</small>}
   {isRegister&&mailEnabled!==false&&<small>请设置 6–128 位独立密码，请勿输入邮箱本身的密码。注册验证后，即可自由选择密码或验证码登录。</small>}
   {isReset&&mailEnabled!==false&&<small>重置完成后，其他已登录设备将自动退出。</small>}
   {isLogin&&method==='code'&&mailEnabled!==false&&<small>验证码 5 分钟内有效，仅可使用一次。</small>}
   {notice&&<p role="status" className="authStatus">{notice}</p>}
   {error&&<p ref={feedback} role="alert" className="authError">{error}</p>}
   <button type="submit" className="primary" disabled={disabled||busy||(needsCode&&mailEnabled===false)}>
     {busy?'正在处理…':isRegister?'注册并登录':isReset?'重置密码并登录':method==='code'?'验证码登录':'邮箱登录'}
   </button>
   {isLogin&&method==='password'&&<div className="line wrap" style={{justifyContent:'flex-end'}}>
     <button type="button" className="smalllink" disabled={disabled||busy} onClick={()=>switchView('reset')}>忘记密码</button>
   </div>}
   {isReset&&<div className="line wrap" style={{justifyContent:'flex-end'}}>
     <button type="button" className="smalllink" disabled={disabled||busy} onClick={()=>switchView('login','password')}>返回登录</button>
   </div>}
   <small>四端使用同一邮箱账号同步清单。首次登录会合并本机和账号里的清单，退出后保留本机清单。</small>
   {!androidApp&&<details className="advanced"><summary>已有设备密钥<ChevronDown/></summary>
     <button type="button" className="soft" onClick={()=>openCloud().catch(()=>setError('请打开云清单网站'))}>打开云清单网页</button>
     <input aria-label="设备密钥" type="password" autoComplete="off" value={key} placeholder="粘贴设备密钥" onChange={e=>setKey(e.target.value)}/>
     <button type="button" className="soft" disabled={disabled||busy||!key.trim()} onClick={()=>void connectManualKey()}>仅连接云端，不上传本机内容</button>
   </details>}
 </form>
}

function Compare({prompt}:{prompt:Prompt}){
 return <div className="profilePanel"><strong>选择要保留的版本</strong>
   <small>选完全部差异后才会提交。取消会保留当前清单。</small>
   {(['local','cloud'] as const).map(side=>{
     const t=prompt[side]
     return <button className="soft" key={side} style={{display:'block',textAlign:'left',whiteSpace:'normal',overflowWrap:'anywhere',height:'auto'}} onClick={()=>prompt.answer(side)}>
       <b>使用{side==='local'?'本机':'云端'}版本</b><br/>{t.title} · {t.deleted?'已删除':t.done?'已完成':t.paused?'已暂停':'进行中'} · {t.deadline||'无截止日'}<br/>{t.note}
       <br/><small>顺序 {t.rank+1} · 上级 {t.parent||'根目录'} · 颜色 {t.color} · {t.character||t.symbol||'无图标'}</small></button>
   })}
   <button className="soft" onClick={()=>prompt.answer('cancel')}>取消合并</button>
 </div>
}

export function Review({resolve,close,children}:{resolve:(select:Select)=>Promise<boolean>,close:()=>void,children:React.ReactNode}){
 const [prompt,show]=useState<Prompt|null>(null)
 const pending=useRef<Prompt|null>(null)
 const active=useRef(true)
 useEffect(()=>{active.current=true;return ()=>{active.current=false;pending.current?.answer('cancel')}},[])
 const [busy,lock]=useState(false)
 async function start(){
   if(busy)return
   lock(true)
   try{
     const done=await resolve(conflict=>new Promise(answer=>{
       if(!active.current)return answer('cancel')
       const next:Prompt={...conflict,answer(value){pending.current=null;show(null);answer(value)}}
       pending.current=next;show(next)
     }))
     if(done&&active.current)close()
   }finally{lock(false)}
 }
 if(prompt)return <Compare prompt={prompt}/>
 return <><button className="primary" disabled={busy} onClick={()=>void start()}>核对两端修改</button>{!busy&&children}</>
}

import {useEffect,useRef,useState,type FormEvent} from 'react'
import {Cloud,ChevronDown} from 'lucide-react'
import {bridgeRequest,cloudEndpoint,validKey} from './devices.ts'
import {connect,openCloud,openPair,cloudAction,androidApp,mac,connectMerged} from './io.ts'
import type {Conflict,Select} from './firstSync.ts'

import {newAttempt,challengeOf,pairWatcher,type Attempt} from './pairing.ts'
type Prompt=Conflict&{answer:(choice:'local'|'cloud'|'cancel')=>void}
type PairState=Attempt & {code:string,profile?:string}

function emailErrorText(code:string){
 switch(code){
  case 'wrong_password':return '密码错误，请重试或点击「忘记密码」。'
  case 'invalid_email':return '请输入有效的邮箱地址。'
  case 'weak_password':return '密码长度需为 6 至 128 位。'
  case 'disabled':return '该账号已被停用。'
  case 'rate_limited':return '操作过于频繁，请稍后再试。'
  case 'provider_disabled':return '云端暂未开启邮箱登录。'
  case 'network':return '无法连接登录服务，请检查网络后重试。'
  default:return '登录未完成，请稍后重试。'
 }
}

export function DeviceLogin({disabled}:{disabled:boolean}){
 const hasInAppEmail=!!androidApp?.emailAuth
 const [key,change]=useState(''),[busy,lock]=useState(false),[error,report]=useState(''),[notice,setNotice]=useState('')
 const [email,setEmail]=useState(''),[password,setPassword]=useState('')
 const [verifyState,setVerifyState]=useState<{existing:boolean,cooldown:number}|null>(null)
 const [pair,setPair]=useState<PairState|null>(null)
 const [browserFlow,setBrowserFlow]=useState(false)
 const working=useRef(false),blocked=useRef(disabled)
 blocked.current=disabled
 useEffect(()=>{
   if(!verifyState||verifyState.cooldown<=0)return
   const timer=window.setTimeout(()=>setVerifyState(v=>v?{...v,cooldown:v.cooldown-1}:null),1000)
   return()=>clearTimeout(timer)
 },[verifyState])
 useEffect(()=>{
   if(androidApp||!pair)return
   const watch=pairWatcher(()=>run(false,true),()=>!document.hidden&&!blocked.current&&!working.current)
   window.addEventListener('focus',watch.resume)
   document.addEventListener('visibilitychange',watch.resume)
   return ()=>{
     watch.stop()
     window.removeEventListener('focus',watch.resume)
     document.removeEventListener('visibilitychange',watch.resume)
   }
 },[pair])
 const [prompt,ask]=useState<Prompt|null>(null)
 const pending=useRef<Prompt|null>(null)
 const active=useRef(true)
 const launched=useRef(false)
 const feedback=useRef<HTMLParagraphElement>(null)
 useEffect(()=>{if(error)feedback.current?.scrollIntoView({block:'center'})},[error])
 useEffect(()=>{active.current=true;return ()=>{active.current=false;setPassword('');androidApp?.endLogin();pending.current?.answer('cancel')}},[])
 // Keep legacy browser-only bridges auto-launching when emailAuth isn't available.
 useEffect(()=>{
   if(!androidApp||hasInAppEmail||disabled||launched.current)return
   launched.current=true
   void start()
 },[disabled,hasInAppEmail])
 useEffect(()=>{
   if(!androidApp||!pair||!browserFlow||disabled||busy||error)return
   let timer:number|undefined
   const resume=()=>{
     clearTimeout(timer)
     if(!document.hidden)timer=window.setTimeout(()=>{
       if(active.current&&!document.hidden&&!pair.grant&&androidApp?.loginTicket())void run()
     },230)
   }
   resume()
   window.addEventListener('todoflow-resume',resume)
   window.addEventListener('focus',resume)
   document.addEventListener('visibilitychange',resume)
   return()=>{
     clearTimeout(timer)
     window.removeEventListener('todoflow-resume',resume)
     window.removeEventListener('focus',resume)
     document.removeEventListener('visibilitychange',resume)
   }
 },[pair,browserFlow,disabled,busy,error])
 async function submitEmail(e:FormEvent){
   e.preventDefault()
   const bridge=androidApp,emailAuth=bridge?.emailAuth
   if(!bridge||!emailAuth||blocked.current||working.current)return
   const address=email.trim().toLowerCase()
   if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)){report('请输入有效的邮箱地址。');return}
   if(password.length<6||password.length>128){report('密码长度需为 6 至 128 位。');return}
   setBrowserFlow(false);setNotice('');report('');setVerifyState(null);lock(true);working.current=true;setPair(null)
   try{
     const attempt=newAttempt()
     const challenge=await challengeOf(attempt)
     if(!active.current)return
     const current:PairState={...attempt,code:challenge.slice(0,6).toUpperCase()}
     const result=await bridgeRequest(id=>emailAuth.call(bridge,id,'login',JSON.stringify({email:address,password,challenge})),25_000)
     if(!active.current)return
     const state=result.data?.state
     if(result.status===200&&state==='ok'){
       setPassword('')
       setPair(current)
       working.current=false
       await run(false,true,current)
       return
     }
     if(result.status===200&&state==='verify'){
       setPassword('')
       setPair(current)
       setVerifyState({existing:!!result.data?.existing,cooldown:result.data?.mailSent?60:0})
       if(result.data?.existing)setNotice('该邮箱尚未验证。请前往邮箱点击验证链接，完成后点击「我已验证，继续登录」。')
       else if(result.data?.mailSent)setNotice('已为你创建账号并发送验证邮件。请在 5 分钟内点击邮件链接后，点「我已验证，继续登录」。')
       else setNotice('已为你创建账号，验证邮件暂未发出，请点击「重发验证邮件」。')
       return
     }
     report(emailErrorText(result.data?.code||''))
   }catch{
     if(active.current)report('无法连接登录服务，请检查网络后重试。')
   }finally{working.current=false;if(active.current)lock(false)}
 }
 async function checkVerified(){
   const bridge=androidApp,emailAuth=bridge?.emailAuth
   if(!bridge||!emailAuth||!pair||blocked.current||working.current)return
   report('');setNotice('');lock(true);working.current=true
   try{
     const challenge=await challengeOf(pair)
     if(!active.current)return
     const result=await bridgeRequest(id=>emailAuth.call(bridge,id,'check',JSON.stringify({challenge})),25_000)
     if(!active.current)return
     const state=result.data?.state
     if(result.status===200&&state==='ok'){
       setVerifyState(null)
       working.current=false
       await run(false,true,pair)
       return
     }
     if(state==='unverified'){report('尚未检测到邮箱验证，请先打开邮件中的验证链接后再试。');return}
     if(state==='expired'){setVerifyState(null);setPair(null);report('验证等待已超时，请重新输入邮箱和密码登录。');return}
     report(emailErrorText(result.data?.code||''))
   }catch{
     if(active.current)report('暂时无法核验邮箱状态，请稍后再试。')
   }finally{working.current=false;if(active.current)lock(false)}
 }
 async function resendVerify(){
   const bridge=androidApp,emailAuth=bridge?.emailAuth
   if(!bridge||!emailAuth||blocked.current||working.current||!verifyState||verifyState.cooldown>0)return
   report('');lock(true);working.current=true
   try{
     const result=await bridgeRequest(id=>emailAuth.call(bridge,id,'resend','{}'),20_000)
     if(!active.current)return
     if(result.data?.state==='sent'){
       setVerifyState(v=>v?{...v,cooldown:60}:null)
       setNotice('验证邮件已重新发送，请查收收件箱或垃圾邮件。')
     }else if(result.data?.state==='expired'){
       setVerifyState(null);setPair(null);report('验证等待已超时，请重新输入邮箱和密码登录。')
     }else report(emailErrorText(result.data?.code||'rate_limited'))
   }catch{
     if(active.current)report('验证邮件发送失败，请稍后重试。')
   }finally{working.current=false;if(active.current)lock(false)}
 }
 async function resetPassword(){
   const bridge=androidApp,emailAuth=bridge?.emailAuth
   if(!bridge||!emailAuth||blocked.current||working.current)return
   const address=email.trim().toLowerCase()
   if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)){report('请先输入要重置密码的邮箱地址。');return}
   report('');setNotice('');lock(true);working.current=true
   try{
     const result=await bridgeRequest(id=>emailAuth.call(bridge,id,'reset',JSON.stringify({email:address})),20_000)
     if(!active.current)return
     if(result.data?.state==='sent')setNotice('如果该邮箱已注册，重置密码邮件已发送，请查收。')
     else report(emailErrorText(result.data?.code||''))
   }catch{
     if(active.current)report('无法发送重置邮件，请检查网络后重试。')
   }finally{working.current=false;if(active.current)lock(false)}
 }
 async function start(){
   if(blocked.current||working.current)return
   setBrowserFlow(true);setVerifyState(null);setNotice('');report('');lock(true);working.current=true;setPair(null)
   try{
     const attempt=newAttempt()
     const challenge=await challengeOf(attempt)
     if(!active.current)return
     await openPair(challenge)
     if(active.current)setPair({...attempt,code:challenge.slice(0,6).toUpperCase()})
   }catch{report('无法打开系统浏览器，请检查默认浏览器。')}finally{working.current=false;lock(false)}
 }
 async function run(manual=false,automatic=false,direct?:PairState):Promise<boolean>{
   if(blocked.current||working.current||!active.current)return false
   working.current=true
   if(!automatic){report('');lock(true)}
   try{
     if(manual){
       const token=key.trim()
       if(!validKey(token))throw Error('请检查设备授权后重试')
       await connect([cloudEndpoint,token])
     }else{
       const current=direct??pair
       if(!current)return true
       if(!current.grant){
         if(Date.now()-current.started>10*60_000){setPair(null);throw Error('本次登录已超时，请重新开始。')}
         const bridge=androidApp
         const ticket=bridge?.loginTicket()
         if(bridge&&!ticket)return false
         const result=bridge
           ?await bridgeRequest(id=>bridge.service(id,'android-redeem',JSON.stringify({secret:current.secret,ticket})))
           :await cloudAction('redeem',JSON.stringify({secret:current.secret,client:mac?'Mac':'Windows'}))
         if(!active.current)return true
         if(bridge&&result.status===401){
           bridge.endLogin();setPair(null)
           throw Error('本次登录已失效，请重新登录。')
         }
         if(result.status===401){
           if(!automatic)report('尚未收到授权。请在浏览器完成登录，授权超过 3 分钟请重新开始。')
           return false
         }
         if(result.status!==200||!result.data?.token||!validKey(result.data.token))throw Error('暂时无法连接登录服务，请稍后再试。')
         current.grant=result.data.token
         if(bridge&&'profile' in result.data&&result.data.profile)current.profile=JSON.stringify(result.data.profile)
       }
       if(!active.current)return true
       if(blocked.current)return false
       report('');lock(true)
       const grant=current.grant
       if(!grant)throw Error('授权失效，请重新登录。')
       await connectMerged(grant,conflict=>new Promise(resolve=>{
         if(!active.current)return resolve('cancel')
         const p:Prompt={...conflict,answer(choice){pending.current=null;ask(null);resolve(choice)}}
         pending.current=p;ask(p)
       }),()=>active.current&&!blocked.current)
       if(androidApp&&active.current&&current.profile)androidApp.setProfile(grant,current.profile)
     }
     if(active.current)location.reload()
     return true
   }catch(e){
     if(active.current)report(e instanceof Error?e.message:String(e))
     return true
   }finally{working.current=false;if(active.current)lock(false)}
 }
 if(prompt)return <Compare prompt={prompt}/>
 if(androidApp&&hasInAppEmail){
   if(verifyState)return <div className="profilePanel">
     <small>{email.trim().toLowerCase()}</small>
     {notice&&<p role="status">{notice}</p>}
     {error&&<p ref={feedback} role="alert" className="authError">{error}</p>}
     <button className="primary" disabled={disabled||busy} onClick={()=>void checkVerified()}>{busy?'正在核验…':'我已验证，继续登录'}</button>
     <button className="soft" disabled={disabled||busy||verifyState.cooldown>0} onClick={()=>void resendVerify()}>
       {verifyState.cooldown>0?'重新发送（'+verifyState.cooldown+'秒）':'重发验证邮件'}
     </button>
     <button className="smalllink" disabled={disabled||busy} onClick={()=>{androidApp?.endLogin();setVerifyState(null);setPair(null);setNotice('');report('')}}>返回修改邮箱</button>
   </div>
   return <form className="accountForm" onSubmit={e=>void submitEmail(e)}>
     <small>支持任意邮箱（Gmail、QQ、163、Outlook 等）。<strong>如果此邮箱未注册，登录将自动为你注册并发送验证邮件。</strong></small>
     <label>邮箱
       <input type="email" inputMode="email" autoComplete="email" placeholder="例如 name@gmail.com"
         value={email} onChange={e=>setEmail(e.target.value)} disabled={disabled||busy} required/>
     </label>
     <label>密码（6 至 128 位独立密码）
       <input type="password" autoComplete="current-password" placeholder="请输入 ToDoFlow 密码"
         value={password} onChange={e=>setPassword(e.target.value)} disabled={disabled||busy} minLength={6} maxLength={128} required/>
     </label>
     {notice&&<p role="status">{notice}</p>}
     {error&&<p ref={feedback} role="alert" className="authError">{error}</p>}
     <button type="submit" className="primary" disabled={disabled||busy}>{busy?'正在登录…':'登录'}</button>
     <div className="line wrap" style={{justifyContent:'space-between'}}>
       <button type="button" className="smalllink" disabled={disabled||busy} onClick={()=>void resetPassword()}>忘记密码</button>
       <button type="button" className="smalllink" disabled={disabled||busy} onClick={()=>void start()}>使用浏览器登录（Google 等）</button>
     </div>
     {browserFlow&&pair&&<small>请在浏览器中完成登录。若未自动返回，请点「打开 ToDoFlow」。</small>}
     <small>请勿输入邮箱本身的密码。首次登录会合并本机和账号里的清单，退出后保留本机清单。</small>
   </form>
 }
 if(androidApp)return <div className="profilePanel">
   {pair&&<small>请在浏览器中选择 Google 或邮箱登录。若未自动返回，请点「打开 ToDoFlow」。</small>}
   <small>首次登录会合并本机和账号里的清单，有冲突时由你选择。退出后保留本机清单，应用进程结束后需要重新登录。</small>
   {busy&&<p role="status">{pair?'正在登录…':'正在处理…'}</p>}
   {error&&<p ref={feedback} role="alert" className="authError">{error}</p>}
   {pair&&error&&(pair.grant||androidApp.loginTicket())&&<button className="soft" disabled={disabled||busy} onClick={()=>void run()}>重试</button>}
   {!busy&&!disabled&&<button className={pair?'smalllink':'primary'} onClick={()=>void start()}>{pair?'重新打开登录页':'重新登录'}</button>}
 </div>
 return <div className="profilePanel">
  <small>不登录也可以在本机使用。首次登录会合并这台设备与账号里的清单，包括备注与已删除项目。冲突时由你选择。请只在自己的设备上登录。</small>
  {pair&&<><strong role="status">{busy?'正在连接云清单…':'请在系统浏览器完成登录'}</strong>
    <small>请确认浏览器显示的设备核对码为 {pair.code}。授权后 3 分钟内切回应用即可自动连接。</small>
    <button className="primary" disabled={disabled||busy} onClick={()=>void run()}>重试连接</button></>}
  <button className={pair?'soft':'primary'} disabled={disabled||busy} onClick={()=>void start()}><Cloud/>{pair?'重新开始登录':'登录或注册 · Google / 邮箱'}</button>
  <small>首次用 Google 登录会自动创建账号。普通邮箱可在登录页选择「邮箱注册」。Windows、Mac 和安卓请使用同一账号。完全退出应用后需重新登录。</small>
  <details className="advanced"><summary>已有设备密钥<ChevronDown/></summary>
   <button className="soft" onClick={()=>openCloud().catch(()=>report('请打开云清单网站'))}>打开云清单网页</button>
   <input aria-label="设备密钥" type="password" autoComplete="off" value={key} placeholder="粘贴设备密钥" onChange={e=>change(e.target.value)}/>
   <button className="soft" disabled={disabled||busy||!key.trim()} onClick={()=>void run(true)}>仅连接云端，不上传本机内容</button>
  </details>
  {error&&<p ref={feedback} role="alert" className="authError">{error}</p>}
 </div>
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

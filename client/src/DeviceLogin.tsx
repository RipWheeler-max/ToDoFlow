import {useEffect,useRef,useState} from 'react'
import {Cloud,ChevronDown} from 'lucide-react'
import {bridgeRequest,cloudEndpoint,validKey} from './devices.ts'
import {connect,openCloud,openPair,cloudAction,androidApp,mac,connectMerged} from './io.ts'
import type {Conflict,Select} from './firstSync.ts'

const hex=(v:Uint8Array)=>Array.from(v,n=>n.toString(16).padStart(2,'0')).join('')
type Prompt=Conflict&{answer:(choice:'local'|'cloud'|'cancel')=>void}

export function DeviceLogin({disabled}:{disabled:boolean}){
 const [key,change]=useState(''),[busy,lock]=useState(false),[error,report]=useState('')
 const [pair,setPair]=useState<{secret:string,code:string}|null>(null)
 const [prompt,ask]=useState<Prompt|null>(null)
 const pending=useRef<Prompt|null>(null)
 const active=useRef(true)
 const launched=useRef(false),inFlight=useRef(false)
 const feedback=useRef<HTMLParagraphElement>(null)
 useEffect(()=>{if(error)feedback.current?.scrollIntoView({block:'center'})},[error])
 useEffect(()=>{active.current=true;return ()=>{active.current=false;androidApp?.endLogin();pending.current?.answer('cancel')}},[])
 // Launch from the Settings tap. A browser handoff can generate visibility,
 // focus and Activity events within the same frame. Redeem each grant only once.
 useEffect(()=>{
   if(!androidApp||disabled||launched.current)return
   launched.current=true
   void start()
 },[disabled])
 useEffect(()=>{
   if(!androidApp||!pair||disabled||busy)return
   let timer:number|undefined
   const resume=()=>{
     clearTimeout(timer)
     if(!document.hidden)timer=window.setTimeout(()=>{
       if(active.current&&!document.hidden&&androidApp?.loginTicket())void run()
     },230)
   }
   window.addEventListener('todoflow-resume',resume)
   window.addEventListener('focus',resume)
   document.addEventListener('visibilitychange',resume)
   return()=>{
     clearTimeout(timer)
     window.removeEventListener('todoflow-resume',resume)
     window.removeEventListener('focus',resume)
     document.removeEventListener('visibilitychange',resume)
   }
 },[pair,disabled,busy])
 async function start(){
   if(disabled||busy||inFlight.current)return
   inFlight.current=true
   report('');lock(true)
   try{
     const secret=hex(crypto.getRandomValues(new Uint8Array(32)))
     const challenge=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret))))
     if(!active.current)return
     setPair({secret,code:androidApp?'':challenge.slice(0,6).toUpperCase()})
     await openPair(challenge)
   }catch{setPair(null);report('无法打开系统浏览器，请检查默认浏览器。')}finally{inFlight.current=false;lock(false)}
 }
 async function run(manual=false){
   if(disabled||busy||inFlight.current)return
   inFlight.current=true
   report('');lock(true)
   try{
     if(manual){
       const token=key.trim()
       if(!validKey(token))throw Error('请检查设备授权后重试')
       await connect([cloudEndpoint,token])
     }else{
       if(!pair)return
       const bridge=androidApp
       const ticket=bridge?.loginTicket()
       if(androidApp&&!ticket)return
       const result=bridge
         ?await bridgeRequest(id=>bridge.service(id,'android-redeem',JSON.stringify({secret:pair.secret,ticket})))
         :await cloudAction('redeem',JSON.stringify({secret:pair.secret,client:mac?'Mac':'Windows'}))
       if(!active.current)return
       if(androidApp&&result.status===401){
         androidApp.endLogin();setPair(null)
         throw Error('本次登录已失效，请重新登录。')
       }
       if(result.status===401)throw Error('还未完成授权或授权已过期。完成网页授权后重试，过期请重新登录。')
       if(result.status!==200||!validKey(result.data?.token))throw Error('服务暂未就绪，请稍后再试。')
       setPair(null)
       await connectMerged(result.data.token,conflict=>new Promise(resolve=>{
         if(!active.current)return resolve('cancel')
         const p:Prompt={...conflict,answer(choice){pending.current=null;ask(null);resolve(choice)}}
         pending.current=p;ask(p)
       }),()=>active.current)
       if(androidApp&&'profile' in result.data&&result.data.profile){
         androidApp.setProfile(result.data.token,JSON.stringify(result.data.profile))
       }
     }
     if(active.current)location.reload()
   }catch(e){report(e instanceof Error?e.message:String(e))}finally{inFlight.current=false;lock(false)}
 }
 if(prompt)return <Compare prompt={prompt}/>
 if(androidApp)return <div className="profilePanel">
   {pair&&<small>请在浏览器中选择 Google 或邮箱登录。若未自动返回，请点「打开 ToDoFlow」。</small>}
   <small>首次登录会合并本机和账号里的清单，有冲突时由你选择。退出后保留本机清单，应用进程结束后需要重新登录。</small>
   {busy&&<p role="status">{pair?'正在登录…':'正在处理…'}</p>}
   {error&&<p ref={feedback} role="alert" className="authError">{error}</p>}
   {pair&&error&&androidApp.loginTicket()&&<button className="soft" disabled={disabled||busy} onClick={()=>void run()}>重试</button>}
   {!busy&&!disabled&&<button className={pair?'smalllink':'primary'} onClick={()=>void start()}>{pair?'重新打开登录页':'重新登录'}</button>}
 </div>
 return <div className="profilePanel">
  <small>不登录也可以在本机使用。首次登录会合并这台设备与账号里的清单，包括备注与已删除项目。冲突时由你选择。请只在自己的设备上登录。</small>
  {pair&&<><strong>设备核对码　{pair.code}</strong><small>在系统浏览器中确认相同的核对码，授权后 3 分钟内返回。</small>
    <button className="primary" disabled={disabled||busy} onClick={()=>void run()}>已授权，完成同步</button></>}
  <button className={pair?'soft':'primary'} disabled={disabled||busy} onClick={()=>void start()}><Cloud/>{pair?'重新开始登录':'使用 Google 或邮箱继续'}</button>
  <small>使用系统浏览器验证。退出账号后返回原本机清单，完全退出应用需重新登录。换账号不会自动转移原清单。</small>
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
 useEffect(()=>{active.current=true;return ()=>{active.current=false;androidApp?.endLogin();pending.current?.answer('cancel')}},[])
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

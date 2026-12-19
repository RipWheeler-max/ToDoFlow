import {useEffect,useState,type FormEvent} from 'react'
import {ChevronDown,Cloud,LogOut,Monitor,Smartphone,Check,Copy,Eye,EyeOff,KeyRound} from 'lucide-react'
import {auth,endpoint,localService,type Device} from './accounts.ts'
import * as io from './io.ts'

const describe=(e:unknown)=>e instanceof Error?e.message:String(e)
const deviceNames:Record<string,string>={mac:'Mac',windows:'Windows',ios:'iPhone',android:'Android'}
export function SignIn({disabled=false}:{disabled?:boolean}){
 const [mode,changeMode]=useState<'login'|'register'>('login')
 const [local,chooseLocal]=useState(io.isDesktop)
 const [url,address]=useState('')
 const [name,username]=useState(''),[password,secret]=useState(''),[confirm,repeat]=useState('')
 const [visible,reveal]=useState(false),[busy,lock]=useState(false),[failure,report]=useState('')
 const create=mode==='register'
 useEffect(()=>{if(io.native)io.load('account-host','').then(address).catch(()=>{})},[])
 async function submit(e:FormEvent){
   e.preventDefault()
   if(busy||disabled)return
   if(password!==confirm&&create)return report('两次输入的密码不一致')
   report('');lock(true)
   try{
     const host=!io.native?'':local?await localService():endpoint(url)
     const device=(deviceNames[io.system]||'设备')+(io.native?' · 应用':' · 浏览器')
     await io.signIn(host,create,name.trim(),password,device)
     if(!local&&io.native)await io.setting('account-host',host).catch(()=>{})
     location.reload()
   }catch(e){report(describe(e));lock(false)}
 }
 return <form className="accountForm" onSubmit={submit}>
  <div className="segments">{(['login','register'] as const).map(k=><button key={k} type="button" className={mode===k?'selected':''} disabled={busy} onClick={()=>{changeMode(k);report('');repeat('');secret('');reveal(false)}}>{k==='login'?'登录':'注册'}</button>)}</div>
  {io.isDesktop&&<label className="option">账号服务<select aria-label="账号服务" value={local?'local':'remote'} onChange={e=>{chooseLocal(e.target.value==='local');report('');secret('');repeat('')}} disabled={busy}>
   <option value="local">本机体验</option><option value="remote">其他服务器</option></select></label>}
  {io.native&&!local&&<label>同步服务器<input required type="url" aria-label="同步服务器" value={url} onChange={e=>address(e.target.value)} placeholder="https://…" autoCapitalize="off" autoComplete="off" disabled={busy}/></label>}
  <p>{local?'账号只在这台电脑上可用。如需跨设备使用，请选择其他服务器。':'在其他设备登录同一服务器和账号，即可同步清单。'}</p>
  <label>用户名<input autoComplete="username" autoCapitalize="off" spellCheck={false} aria-label="用户名" value={name} required maxLength={40} placeholder="3–40 个字符，支持中文" onChange={e=>username(e.target.value)} disabled={busy}/></label>
  <label>密码<span className="passbox"><input autoComplete={create?'new-password':'current-password'} type={visible?'text':'password'} aria-label="密码" value={password} placeholder={create?'至少 12 个字符':'输入密码'} required maxLength={256} onChange={e=>secret(e.target.value)} disabled={busy}/>
    <button type="button" aria-label={visible?'隐藏密码':'显示密码'} onClick={()=>reveal(!visible)}>{visible?<EyeOff/>:<Eye/>}</button></span></label>
  {create&&<label>确认密码<input type="password" autoComplete="new-password" aria-label="确认密码" value={confirm} placeholder="再次输入密码" onChange={e=>repeat(e.target.value)} required maxLength={256} disabled={busy}/></label>}
  {failure&&<p role="alert" className="authError">{failure}</p>}
  <button type="submit" className="primary" disabled={disabled||busy||!name.trim()||!password||(create&&!confirm)}>{busy?'正在连接…':create?'注册并登录':'登录并同步'}</button>
  {io.native&&<small>本机清单会保留。首次登录后，可自行选择是否复制到空账号。</small>}
 </form>
}
export function Profile({disabled=false}:{disabled?:boolean}){
 const me=io.account!
 const [devices,show]=useState<Device[]>([]),[error,report]=useState(''),[working,block]=useState(false)
 const [choice,pick]=useState(''),[password,secret]=useState(''),[next,update]=useState(''),[again,repeat]=useState('')
 const [copied,copy]=useState(false)
 const url=io.native?new URL(io.connection[0]).origin:location.origin
 const refresh=()=>auth<{devices:Device[]}>('devices',io.connection).then(v=>show(v.devices))
 useEffect(()=>{refresh().catch(e=>report(describe(e)))},[])
 async function run(op:()=>Promise<unknown>){
   if(working||disabled)return
   report('');block(true)
   try{await op();pick('')}catch(e){report(describe(e))}finally{block(false)}
 }
 return <section className="profilePanel">
  <div className="profileLine"><b>{me.username.slice(0,1).toUpperCase()}</b><div className="grow"><strong>{me.username}</strong><small>{me.device} · 已登录</small></div></div>
  <button className="serverLine" title="复制服务地址" onClick={()=>navigator.clipboard.writeText(url).then(()=>copy(true)).catch(()=>report('未能复制地址'))}><Cloud/><span className="grow">{url}</span>{copied?<Check/>:<Copy/>}</button>
  {/^(127\.0\.0\.1|localhost)$/.test(new URL(url).hostname)&&<p>本机服务仅限这台电脑。将地址复制到本机浏览器，即可用同一账号登录。</p>}
  <details open={!!choice&&choice!=='password'&&choice!=='logout'?true:undefined} onToggle={e=>{if(e.currentTarget.open)refresh().catch(e=>report(describe(e)))}}>
   <summary>已登录设备 · {devices.length}<ChevronDown/></summary>
   {devices.map(d=><div className="deviceLine" key={d.id}>{/iPhone|Android/.test(d.label)?<Smartphone/>:<Monitor/>}
    <div className="grow">{d.label}<small>{new Date(d.lastSeen).toLocaleString('zh-CN')}</small></div>
    {d.current?<small>当前</small>:choice===d.id?<><button className="danger" disabled={working} onClick={()=>run(async()=>{await auth('revoke',io.connection,{id:d.id});await refresh()})}>确认移除</button><button onClick={()=>pick('')}>取消</button></>:<button onClick={()=>pick(d.id)}>移除</button>}
   </div>)}
  </details>
  {choice==='password'?<form className="accountForm" onSubmit={e=>{e.preventDefault();if(next!==again)return report('两次输入的新密码不一致');if(next===password)return report('新密码需与旧密码不同');run(async()=>{await auth('password',io.connection,{password,next});await io.signOut(false)})}}>
    <input type="password" autoComplete="current-password" placeholder="当前密码" required value={password} onChange={e=>secret(e.target.value)}/>
    <input type="password" autoComplete="new-password" placeholder="新密码，至少 12 个字符" required value={next} onChange={e=>update(e.target.value)}/>
    <input type="password" autoComplete="new-password" placeholder="再输一次新密码" required value={again} onChange={e=>repeat(e.target.value)}/>
    <p>修改成功后所有设备都会退出登录。</p><div className="actions"><button type="button" onClick={()=>{secret('');update('');repeat('');pick('')}}>取消</button><button className="primary" disabled={working||disabled}>确认修改</button></div>
   </form>:choice==='logout'?<div className="actions"><button onClick={()=>pick('')}>取消</button><button className="danger" disabled={working||disabled} onClick={()=>run(()=>io.signOut())}>确认退出登录</button></div>:<div className="line wrap"><button className="soft" onClick={()=>pick('password')}><KeyRound/>修改密码</button><span className="grow"/><button className="soft" onClick={()=>pick('logout')}><LogOut/>退出登录</button></div>}
  {error&&<p role="alert" className="authError">{error}</p>}
 </section>
}

import {useEffect,useRef,useState} from 'react'
import {Cloud,ChevronDown} from 'lucide-react'
import {cloudEndpoint,validKey} from './devices.ts'
import {emailCredential,loginError} from './email.mjs'
import {connect,openCloud,cloudAction,androidApp,mac} from './io.ts'

export function DeviceLogin({disabled}:{disabled:boolean}){
 const [key,change]=useState(''),[busy,lock]=useState(false),[error,report]=useState('')
 const [email,address]=useState(''),[password,secret]=useState(''),[again,repeat]=useState('')
 const [create,register]=useState(false)
 const feedback=useRef<HTMLParagraphElement>(null)
 useEffect(()=>{if(error)feedback.current?.scrollIntoView({block:'center'})},[error])
 async function run(legacy:boolean){
   if(disabled||busy)return
   report('');lock(true)
   try{
     let token=key.trim()
     if(!legacy){
       if(create&&password!==again)throw Error('两次输入的密码不一致')
       const credential=await emailCredential(email,password)
       const result=await cloudAction(create?'register':'login',JSON.stringify({...credential,client:androidApp?'Android':mac?'Mac':'Windows'}))
       if(result.status!==200)throw Error(loginError(result.status))
       token=result.data?.token
     }
     if(!validKey(token))throw Error('请检查设备授权后重试')
     await connect([cloudEndpoint,token])
     location.reload()
   }catch(e){report(e instanceof Error?e.message:String(e));lock(false)}
 }
 return <div className="profilePanel">
  <form className="accountForm" onSubmit={e=>{e.preventDefault();void run(false)}}>
   <div className="segments">{['邮箱登录','注册账号'].map((s,i)=><button key={s} type="button" className={create===!!i?'selected':''} disabled={busy} onClick={()=>{register(!!i);report('');secret('');repeat('')}}>{s}</button>)}</div>
   <label>邮箱地址<input type="email" required autoComplete="username" autoCapitalize="none" spellCheck={false} value={email} placeholder="name@example.com" onChange={e=>address(e.target.value)} maxLength={254}/></label>
   <label>ToDoFlow 密码<input type="password" required autoComplete={create?'new-password':'current-password'} minLength={6} maxLength={128} value={password} placeholder={create?'设置至少 6 位的独立密码':'请输入 ToDoFlow 密码'} onChange={e=>secret(e.target.value)}/></label>
   {create&&<><label>确认密码<input type="password" required autoComplete="new-password" value={again} onChange={e=>repeat(e.target.value)}/></label><small>建议使用更长的独立密码，请勿输入邮箱本身的密码。公测版不验证邮箱归属，暂不支持邮件找回。</small></>}
   <button type="submit" className="primary" disabled={disabled||busy}><Cloud/>{busy?'正在连接…':create?'注册并同步':'登录云清单'}</button>
   <small>首次连接不会自动上传本机清单。完全退出后需要重新登录。</small>
  </form>
  <details className="advanced"><summary>旧版清单与设备密钥<ChevronDown/></summary>
   <button className="soft" onClick={()=>openCloud().catch(()=>report('请打开云清单网站'))}>打开网页找回旧清单</button>
   <input aria-label="设备密钥" type="password" autoComplete="off" value={key} placeholder="粘贴设备密钥" onChange={e=>change(e.target.value)}/>
   <button className="soft" disabled={disabled||busy||!key.trim()} onClick={()=>void run(true)}>连接旧版清单</button>
  </details>
  {error&&<p ref={feedback} role="alert" className="authError">{error}</p>}
 </div>
}

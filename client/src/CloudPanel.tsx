import {useState} from 'react'
import {ChevronDown,Copy,LogOut,Monitor,Cloud} from 'lucide-react'
import {cloud,scope,emailWeb,webToken,leaveWeb} from './io.ts'
type Grant={id:string,label:string,expires:number}
type Issued=Grant&{key:string}

async function api<T>(path:string,config:RequestInit={}):Promise<T>{
 const headers=new Headers(config.headers)
 headers.set('X-ToDoFlow-Space',cloud)
 if(emailWeb)headers.set('X-ToDoFlow-Session',webToken)
 if(config.body)headers.set('Content-Type','application/json')
 const res=await fetch('/v1/'+path,{...config,headers,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)})
 const value=await res.json().catch(()=>null)
 if(res.status===403||res.status===401)throw Error('登录状态有变化，请重新打开网页')
 if(value?.error==='device_limit')throw Error('最多可授权 8 台设备，请先移除旧设备')
 if(res.status===409)throw Error('清单刚刚发生了变化，请刷新后再试')
 if(!res.ok||!value)throw Error('操作未成功，请重试')
 return value as T
}
export function CloudPanel({locked,revision}:{locked:boolean,revision:number}){
 const [devices,setDevices]=useState<Grant[]>([]),[issued,reveal]=useState<Issued|null>(null)
 const [label,name]=useState(''),[choice,choose]=useState(''),[message,report]=useState('')
 const [working,busy]=useState(false),[confirm,enter]=useState('')
 const endpoint=location.origin+'/v1/sync'
 async function run(fn:()=>Promise<void>){
  if(working)return
  busy(true);report('')
  try{await fn()}catch(err){report(err instanceof Error?err.message:'请重试')}finally{busy(false)}
 }
 const reload=()=>api<{devices:Grant[]}>('devices').then(v=>setDevices(v.devices))
 const copy=(s:string,msg:string)=>run(async()=>{await navigator.clipboard.writeText(s);report(msg)})
 function reset(){
  return run(async()=>{
   if(confirm!=='清空云端清单'||locked)return
   await api('clear',{method:'DELETE',headers:{'X-Confirm-Clear':'clear-my-workspace','X-ToDoFlow-Revision':String(revision)}})
   const prefix='tf:'+scope()
   for(const k of Object.keys(localStorage))if(k.startsWith(prefix))localStorage.removeItem(k)
   if(emailWeb)leaveWeb();else location.reload()
  })
 }
 return <section className="profilePanel cloudPanel">
  <p>{emailWeb?'已使用邮箱登录。在应用中输入相同邮箱和 ToDoFlow 密码即可同步。外观和图片保留在本机。':'这是原登录方式下的清单。请先导出备份，再用新邮箱账号登录并恢复，两个空间不会自动合并。'}</p>
  <button className="serverLine" disabled={working} onClick={()=>copy(location.origin+'/','已复制云清单网址')}><Cloud/><span className="grow">复制云清单网址</span><Copy/></button>
  <details onToggle={e=>{if(e.currentTarget.open)void run(reload);else{reveal(null);report('')}}}>
   <summary><Monitor/>{emailWeb?'管理设备与旧版授权':'连接设备'}<ChevronDown/></summary>
   <p>旧客户端可以粘贴下方生成的设备密钥。每台设备请单独授权。密钥可读写清单，请勿分享。</p>
   {issued?<div className="accountForm">
     <strong>{issued.label} 的密钥仅显示一次</strong>
     <input aria-label="设备密钥" type="password" autoComplete="off" value={issued.key} readOnly onFocus={e=>e.target.select()}/>
     <button className="primary" disabled={working} onClick={()=>copy(issued.key,'已复制密钥，请只粘贴到自己的应用')}>复制设备密钥</button>
     <button className="soft" onClick={()=>{reveal(null);report('')}}>已保存，隐藏密钥</button>
    </div>:<form className="accountForm" onSubmit={e=>{e.preventDefault();if(!label.trim())return;void run(async()=>{
     const grant=await api<Issued>('devices',{method:'POST',body:JSON.stringify({action:'add',label:label.trim()})})
     reveal(grant);name('');await reload()
    })}}>
     <input aria-label="设备名称" required maxLength={40} value={label} onChange={e=>name(e.target.value)} placeholder="设备名称，如家里的 Windows"/>
     <button className="primary" disabled={working||!label.trim()}>生成 7 天有效的密钥</button>
    </form>}
   <details><summary>使用 0.3.0 桌面版</summary>
    <p>在「同步与备份 → 使用设备密钥」粘贴服务地址和密钥。</p>
   <button className="serverLine" disabled={working} onClick={()=>copy(endpoint,'服务地址已复制')}><span className="grow">复制服务地址</span><Copy/></button>
   <small>{endpoint}</small>
   </details>
   {devices.map(d=><div className="deviceLine" key={d.id}><div className="grow">{d.label}<small>{new Date(d.expires).toLocaleDateString()} 到期</small></div>
     {choice===d.id?<><button className="danger" disabled={working} onClick={()=>run(async()=>{
      await api('devices',{method:'POST',body:JSON.stringify({action:'revoke',id:d.id})})
      if(issued?.id===d.id)reveal(null)
      choose('');await reload()
     })}>确认撤销</button><button onClick={()=>choose('')}>取消</button></>:<button onClick={()=>choose(d.id)}>撤销</button>}
   </div>)}
  </details>
  <details onToggle={e=>{if(!e.currentTarget.open)enter('')}}>
   <summary>清空云端清单<ChevronDown/></summary>
   <p>将永久清空此账号的全部云端任务、已删除项目和本浏览器的相关偏好，并撤销所有设备密钥。其他设备上已保存的副本不受影响。请先导出备份。</p>
   <input aria-label="清空确认" value={confirm} placeholder="输入「清空云端清单」确认" onChange={e=>enter(e.target.value)}/>
   <button className="danger" disabled={locked||working||confirm!=='清空云端清单'} onClick={reset}>永久清空</button>
  </details>
  {message&&<p role="status">{message}</p>}
  <div className="actions"><a href="/privacy" target="_blank" rel="noreferrer">隐私说明</a>
   <button disabled={locked||working} className="soft" onClick={()=>emailWeb?run(async()=>{await api('auth/logout',{method:'POST',body:'{}'});leaveWeb()}):location.assign('/signout-with-chatgpt?return_to=%2F')}><LogOut/>退出登录</button></div>
 </section>
}

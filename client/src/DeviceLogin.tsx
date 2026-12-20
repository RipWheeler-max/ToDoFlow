import {useState} from 'react'
import {Cloud,ExternalLink} from 'lucide-react'
import {cloudEndpoint,validKey} from './devices.ts'
import {connect,openCloud} from './io.ts'

export function DeviceLogin({disabled}:{disabled:boolean}){
 const [key,change]=useState(''),[busy,lock]=useState(false),[error,report]=useState('')
 return <form className="accountForm" onSubmit={async e=>{
   e.preventDefault()
   if(disabled||busy)return
   if(!validKey(key.trim()))return report('请完整复制云清单生成的设备密钥')
   lock(true);report('')
   try{await connect([cloudEndpoint,key.trim()]);location.reload()}
   catch(e){report(e instanceof Error?e.message:String(e));lock(false)}
 }}>
  <p>在系统浏览器中选择「使用 ChatGPT 继续」，用邮箱或 Google 登录。</p>
  <button type="button" className="primary" disabled={disabled||busy} onClick={()=>openCloud().catch(()=>report('请在浏览器打开 '+new URL(cloudEndpoint).origin))}><ExternalLink/>邮箱或 Google 登录</button>
  <label>设备密钥<small>在网页的「我的云清单 → 连接设备」生成密钥，复制后粘贴到这里。</small>
    <input required type="password" autoComplete="off" autoCapitalize="off" spellCheck={false} value={key} placeholder="粘贴这台设备的密钥" onChange={e=>{change(e.target.value);report('')}} disabled={disabled||busy}/>
  </label>
  {error&&<p role="alert" className="authError">{error}</p>}
  <button type="submit" className="soft" disabled={disabled||busy||!key.trim()}><Cloud/>{busy?'正在连接…':'连接云清单'}</button>
  <small>本机清单独立保留，首次连接不会自动上传。密钥 7 天有效，完全退出应用后需重新粘贴，请勿分享。</small>
 </form>
}

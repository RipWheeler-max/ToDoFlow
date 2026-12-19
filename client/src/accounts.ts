import {invoke,isTauri} from '@tauri-apps/api/core'
export type Actor={id:string;username:string;session:string;device:string;expires:number}
export type Device={id:string;label:string;created:number;lastSeen:number;current:boolean}
export type Pair=[string,string]
const native=isTauri()
const messages:Record<string,string>={
 invalid_login:'用户名或密码不正确',name_taken:'用户名已注册，请直接登录或换一个名称',
 invalid_name:'用户名限 3–40 个中文、字母、数字或 . _ -',invalid_password:'密码需为 12–128 个字符，请勿只使用空格',
 invalid_device:'请输入有效的设备名称',session_expired:'登录已失效，请重新登录',registration_disabled:'此服务器未开放注册，请联系管理员',
 later:'尝试次数过多，请稍后再试',unknown_device:'该设备已退出，请刷新列表',not_found:'此服务器未启用账号服务'
}
export const localService=()=>invoke<string>('start_account_server')
export function endpoint(value:string){
  let url:URL
  try{url=new URL(value.trim())}catch{throw Error('请填写完整的服务器地址')}
  if((url.protocol!=='https:'&&!(url.protocol==='http:'&&['localhost','127.0.0.1'].includes(url.hostname)))
      ||url.password||url.username||url.hash||url.search||!['/','/v1/sync','/v1/sync/'].includes(url.pathname))
    throw Error('请输入 HTTPS 根地址或本机回环地址')
  return url.origin+'/v1/sync'
}
type Method='register'|'login'|'devices'|'revoke'|'password'|'logout'|'me'
export class SignedOut extends Error {}
export async function auth<T>(action:Method,pair:Pair,payload?:Record<string,string>):Promise<T>{
  const body=payload?JSON.stringify(payload):null
  const [url,token]=pair
  let status:number,data:T&{error?:string}
  if(native){
    const result=await invoke<{status:number;data:typeof data}>('auth_request',{url:endpoint(url),action,token,body})
    status=result.status;data=result.data
  }else{
    const headers:Record<string,string>={'content-type':'application/json'}
    if(token)headers.authorization='Bearer '+token
    const response=await fetch('/v1/auth/'+action,{method:body?'POST':'GET',body,headers,credentials:'omit',cache:'no-store',
      redirect:'error',signal:AbortSignal.timeout(12000)})
    status=response.status
    data=await response.json().catch(()=>null)
  }
  if(status===401&&data?.error==='session_expired')throw new SignedOut(messages.session_expired)
  if(status!==200||!data)throw Error(messages[data?.error||'']||(status===404?'此服务不支持账号登录':'登录服务暂时不可用'))
  return data
}

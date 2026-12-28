export const cloudEndpoint='https://todoflow-cloud.roguesky029.workers.dev/v1/sync'
export const validKey=(key:string)=>/^tfd_[a-f0-9]{64}$/.test(key)
export function deviceScope(value:unknown){
  if(typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value))throw Error('无法确认账号空间，请稍后重新连接')
  return 'device-cloud-'+value+'-'
}
export function refreshDelay(quietMs:number){
  return quietMs<60_000?10_000:quietMs<300_000?30_000:180_000
}
export type AndroidBridge={
  appearance?:(dark:boolean,theme:number)=>void
  save:(json:string)=>void
  service:(id:string,action:string,json:string|null)=>void
  openRelease:(github:boolean)=>void
  openCloud:()=>void
  setProfile:(key:string,profile:string)=>void
  currentProfile:()=>string
  avatar:(id:string)=>void
  currentKey:()=>string
  useKey:(key:string)=>void
  sync:(id:string,key:string,body:string|null,known:number)=>void
}
type Reply=(status:number,text:string)=>void
const requests=new Map<string,Reply>()
export function receive(id:string,status:number,text:string){
  requests.get(id)?.(status,text)
}
export function androidRequest(bridge:AndroidBridge,url:string,key:string,body:string|undefined,known:number){
  if(url!==cloudEndpoint||!validKey(key))throw Error('请从云清单复制有效的设备密钥')
  return bridgeRequest(id=>bridge.sync(id,key,body??null,known))
}
export function bridgeRequest(send:(id:string)=>void,timeoutMs=26000){
  return new Promise<{status:number,data:any}>((resolve,reject)=>{
    const id=crypto.randomUUID()
    const finish=()=>{clearTimeout(timer);requests.delete(id)}
    const timer=setTimeout(()=>{finish();reject(Error('连接超时，请重试'))},timeoutMs)
    requests.set(id,(status,text)=>{
      finish()
      if(!status)return reject(Error('无法连接云清单，请检查网络'))
      if(status!==200){
        if(!text)return resolve({status,data:null})
        try{
          const json=new TextDecoder().decode(Uint8Array.from(atob(text),v=>v.charCodeAt(0)))
          return resolve({status,data:JSON.parse(json)})
        }catch{return resolve({status,data:null})}
      }
      try{
        const json=new TextDecoder().decode(Uint8Array.from(atob(text),v=>v.charCodeAt(0)))
        resolve({status,data:JSON.parse(json)})
      }catch{reject(Error('云清单响应格式异常'))}
    })
    try{send(id)}catch(e){finish();reject(e)}
  })
}

import {payload} from './pending.ts'
import {mergeFirst,firstPolicy,type Select} from './firstSync.ts'
import {receive,bridgeRequest,cloudEndpoint,validKey,deviceScope,androidRequest,type AndroidBridge} from './devices.ts'
import {invoke,isTauri} from '@tauri-apps/api/core'
import {listen} from '@tauri-apps/api/event'
import {changeBody,checkItems,type SyncItem} from './compat/workspace.ts'
import {offlineRead,offlineSave,offlineSetting} from './portable.ts'
import {auth,SignedOut,type Actor,type Pair} from './accounts.ts'
export const native=isTauri()
const appWindow=window as Window & {ToDoFlowAndroid?:AndroidBridge;toDoFlowReply?:typeof receive}
export const androidApp=appWindow.ToDoFlowAndroid
if(androidApp)appWindow.toDoFlowReply=receive
export const openCloud=async()=>androidApp?androidApp.openCloud():invoke<void>('open_cloud')
let grantSpace=''
let supportsDelta=false
const spaceMapKey='cloud-space-bind'
async function tokenDigest(token:string){
  if(!globalThis.crypto?.subtle)return ''
  try{
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('todoflow:space:'+token))
    return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('')
  }catch{return ''}
}
type SpaceBind=Record<string,{space:string;delta?:boolean}>
async function rememberCloudSpace(token:string,space:string,delta:boolean){
  const hash=await tokenDigest(token)
  if(!hash)return
  try{
    const prev=await load<SpaceBind>(spaceMapKey,{})
    const entries=Object.entries({...prev,[hash]:{space,delta}}).slice(-8)
    await setting(spaceMapKey,Object.fromEntries(entries))
  }catch{}
}
async function forgetCloudCache(token:string,target:string){
  if(target&&!localOnly()){
    try{await setting(target+'snapshot',null)}catch{}
  }
  const hash=token?await tokenDigest(token):''
  if(!hash)return
  try{
    const prev=await load<SpaceBind>(spaceMapKey,{})
    if(prev&&hash in prev){delete prev[hash];await setting(spaceMapKey,prev)}
  }catch{}
}
export async function cachedScope(){
  if(cloud)return 'cloud-'+cloud+'-'
  if(usingCloud()){
    if(grantSpace)return grantSpace
    const hash=await tokenDigest(connection[1])
    if(!hash)return ''
    try{
      const map=await load<SpaceBind>(spaceMapKey,{})
      const hit=map?.[hash]
      if(hit&&typeof hit.space==='string'&&/^device-cloud-[a-f0-9]{64}-$/.test(hit.space)){
        grantSpace=hit.space
        supportsDelta=hit.delta===true
        return grantSpace
      }
    }catch{}
    return ''
  }
  if(account)return 'account-'+account.id+'-'
  return localOnly()?scope():''
}
export async function readCache(target:string):Promise<Snap|null>{
  if(!target||localOnly())return null
  try{
    const raw=await load<Snap|null>(target+'snapshot',null)
    if(!raw||!Number.isSafeInteger(raw.revision)||raw.revision<0||!Array.isArray(raw.items))return null
    checkItems(raw.items)
    return raw
  }catch{return null}
}
export async function writeCache(target:string,snap:Snap){
  if(!target||localOnly())return
  try{await setting(target+'snapshot',snap)}catch{}
}
export const usingCloud=()=>connection[0]===cloudEndpoint
export const localOnly=()=>(offline||native)&&!connection[0]
export const offline=!native&&(location.protocol==='file:'||document.documentElement.hasAttribute('data-offline'))
// Bound to the current signed-in page. The server verifies the identity on each request.
export const emailWeb=!native&&!offline&&document.documentElement.dataset.email==='true'
const readWeb=(k:string)=>{
  try{return localStorage.getItem(k)||sessionStorage.getItem(k)||''}catch{return sessionStorage.getItem(k)||''}
}
export const webToken=emailWeb?readWeb('tf.email.session'):''
export const cloud=emailWeb?readWeb('tf.email.space'):!native&&!offline?document.documentElement.dataset.cloud||'':''
export function leaveWeb(reason=''){
  const oldSpace=cloud
  try{if(oldSpace)localStorage.removeItem('tf:cloud-'+oldSpace+'-snapshot')}catch{}
  try{localStorage.removeItem('tf.email.session');localStorage.removeItem('tf.email.space');localStorage.removeItem('tf.email.hint')}catch{}
  sessionStorage.removeItem('tf.email.session')
  sessionStorage.removeItem('tf.email.space')
  sessionStorage.removeItem('tf.email.hint')
  if(reason)try{sessionStorage.setItem('tf.signedOutReason',reason)}catch{}
  location.replace('/')
}
export const community=!!cloud&&document.documentElement.dataset.community==='true'
const q=new URLSearchParams(location.search)
export const preview=q.get('preview')||''
export const pin=q.get('pin')||''
export const profile=pin?'pin-'+pin:preview||'main'
export const isPhone=!!androidApp||preview==='ios'||preview==='android'||(!preview&&/Android|iPhone/.test(navigator.userAgent))
export const isDesktop=native&&!isPhone&&!/Android|iPhone|iPad/.test(navigator.userAgent)
export const mac=/Mac/.test(navigator.platform)
export const system=preview||(/Android/.test(navigator.userAgent)?'android':/iPhone|iPad/.test(navigator.userAgent)?'ios':mac?'mac':'windows')
const popups=new Map<string,Window>()
export const panel=async(action:string,id='',title='ToDoFlow Next')=>{
  if(native)return invoke('panel',{action,id,title})
  if(action==='preview'||action==='pin'){
    const url=new URL(location.href)
    url.search='';url.hash='';url.searchParams.set(action,id)
    const page=window.open(url.href,'tf-'+action+id,'width='+(action==='pin'?310:/ios|android/.test(id)?390:1080)+',height='+(action==='pin'?480:720))
    if(!page)throw Error('请允许当前页面打开独立窗口')
    if(action==='pin')popups.set(id,page)
  }
  if(action==='unpin'){popups.get(id)?.close();popups.delete(id)}
  if(action==='close')window.close()
  if(action==='show'){
    const w=window.opener as Window|null
    if(!offline)w?.postMessage({navigate:id},location.origin)
    else if(w&&!w.closed)w.focus()
    else {const url=new URL(location.href);url.search='';window.open(url.href)}
    w?.focus()
  }
}
export function closedPopups(){
  const closed:string[]=[]
  for(const [id,w] of popups)if(w.closed){closed.push(id);popups.delete(id)}
  return closed
}
export const on=(event:string,fn:(payload:string)=>void)=>native?listen<string>(event,e=>fn(e.payload)):Promise.resolve(()=>{})
export function setting(key:string,value?:unknown):Promise<string|null>{
  if(offline)return offlineSetting(key,value)
  if(native)return invoke('setting',{key,value:value===undefined?null:JSON.stringify(value)})
  if(value!==undefined)localStorage.setItem('tf:'+key,JSON.stringify(value))
  return Promise.resolve(localStorage.getItem('tf:'+key))
}
export async function load<T>(key:string,fallback:T):Promise<T>{
  const data=await setting(key)
  return data===null?fallback:JSON.parse(data)
}
export async function backup(data:unknown){
  const text=JSON.stringify(data,null,2)
  if(offline&&androidApp){
    if(text.length>64*1024*1024)throw Error('备份超过 64 MiB，请先减少本机图片')
    androidApp.save(text)
    return false // Android reports completion after the system file picker returns.
  }
  if(isDesktop)return invoke<boolean>('export_backup',{data:text})
  const uri=URL.createObjectURL(new Blob([text],{type:'application/json'}))
  const a=document.createElement('a');a.href=uri;a.download='ToDoFlow-Next.json';a.click();setTimeout(()=>URL.revokeObjectURL(uri),5000)
  return true
}
export type Snap={revision:number,items:SyncItem[]}
export const demoURL='http://127.0.0.1:17831/v1/sync'
export let connection:[string,string]=['','']
export let account:Actor|null=null
export const isAccount=(pair:Pair)=>/^tf3_[a-zA-Z0-9_-]{43}$/.test(pair[1])
export function scope(){
  if(cloud)return 'cloud-'+cloud+'-'
  if(usingCloud()){if(!grantSpace)throw Error('未确认账号空间');return grantSpace}
  if(account)return 'account-'+account.id+'-'
  return connection[0]?'server-'+connection[0]+'-':'device-'
}
export async function session(pair?:Pair){
  if(androidApp){
    if(pair){
      if((pair[0]||pair[1])&&(pair[0]!==cloudEndpoint||!validKey(pair[1])))throw Error('设备密钥格式有误')
      androidApp.useKey(pair[1])
    }
    const key=androidApp.currentKey()
    connection=key?[cloudEndpoint,key]:['','']
    return connection
  }
  if(offline||cloud)return connection
  if(native)connection=await invoke('session',{pair:pair??null})
  else{
    if(pair)sessionStorage.setItem('tf-pair',pair[1])
    connection=['',sessionStorage.getItem('tf-pair')||'']
  }
  if(!pair&&isAccount(connection)){
    try{
      const me=await auth<Actor>('me',connection)
      if(!/^[0-9a-f-]{36}$/.test(me.id))throw Error('服务器账号标识异常')
      account=me
    }catch(e){
      if(e instanceof SignedOut){await session(['','']);location.reload()}
      throw e
    }
  }
  return connection
}
export type CloudAuthAction='config'|'email-send'|'email-login'|'email-reset'|'login'|'register'|'logout'|'usage'
export async function cloudAction(action:CloudAuthAction,body?:string){
  const payload=action==='config'?null:(body??'{}')
  if(androidApp)return bridgeRequest(id=>androidApp.service(id,action,payload))
  if(!native)throw Error('请使用网页登录')
  return invoke<{status:number,data:any}>('auth_request',{
    url:cloudEndpoint,action,body:payload,token:action==='logout'?connection[1]:''
  })
}
export async function disconnectCloud(){
  if(!usingCloud())return
  const oldToken=connection[1],oldSpace=grantSpace
  const {status}=await cloudAction('logout','{}')
  if(status!==200&&status!==401)throw Error('无法退出，请检查网络后重试')
  await forgetCloudCache(oldToken,oldSpace)
  await signOut(false)
}
export async function signIn(url:string,create:boolean,username:string,password:string,device:string){
  const reply=await auth<Actor&{token:string}>(create?'register':'login',[url,''],{username,password,device})
  if(!isAccount([url,reply.token]))throw Error('登录响应无效')
  await connect([url,reply.token])
}
export async function signOut(remote=true,reason=''){
  if(emailWeb){leaveWeb(reason);return}
  if(cloud){location.reload();return}
  if(usingCloud())await forgetCloudCache(connection[1],grantSpace)
  if(remote&&isAccount(connection)){
    try{await auth('logout',connection,{})}catch(e){if(!(e instanceof SignedOut))throw e}
  }
  await session(['',''])
  if(reason)try{sessionStorage.setItem('tf.signedOutReason',reason)}catch{}
  location.reload()
}
async function request(body?:string,pair=connection,known=-1){
  let status:number,data:Snap&{workspace?:string,delta?:boolean}
  if(androidApp){
    const result=await androidRequest(androidApp,pair[0],pair[1],body,known)
    status=result.status;data=result.data
  }else if(native){
    const result=await invoke<{status:number,data:Snap}>('sync_request',{url:pair[0],token:pair[1],body:body??null,known})
    status=result.status;data=result.data
  }else{
    const headers:Record<string,string>={'content-type':'application/json','X-ToDoFlow':'local'}
    if(cloud)headers['X-ToDoFlow-Space']=cloud
    if(emailWeb)headers['X-ToDoFlow-Session']=webToken
    if(known>=0)headers['X-ToDoFlow-Revision']=String(known)
    if(pair[1])headers.Authorization='Bearer '+pair[1]
    const result=await fetch('/v1/sync',{method:body?'PUT':'GET',headers,body,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)})
      .catch(()=>{throw Error('无法连接云清单，请检查网络')})
    status=result.status;data=await result.json().catch(()=>null)
  }
  if(cloud&&(status===401||status===403))throw new SignedOut('登录已变更，请重新打开清单')
  if(status===409)throw Error('stale')
  if(status===401&&isAccount(pair)){
    if(pair===connection)throw new SignedOut('本设备已退出，请重新登录')
    throw Error('登录已失效，请重试')
  }
  if(status===401&&pair[0]===cloudEndpoint){
    if(pair===connection)throw new SignedOut('设备授权已过期或被撤销，请重新登录')
    throw Error('设备授权已过期或被撤销，请重新登录')
  }
  if(status===401)throw Error('请登录或输入有效的设备密钥')
  if(status===413)throw Error('清单超过 1 MiB，请先导出备份并缩减内容')
  if(status===422)throw Error('同步服务拒绝了本次修改，请检查层级或恢复缺失的项目')
  if(status!==200||!Number.isSafeInteger(data?.revision))throw Error('无法同步，服务状态 '+status)
  if(pair[0]===cloudEndpoint&&!body&&known<0){
    const space=deviceScope(data.workspace)
    if(pair===connection){
      if(grantSpace&&space!==grantSpace)throw new SignedOut('账号已变更')
      grantSpace=space
      supportsDelta=data.delta===true
      void rememberCloudSpace(pair[1],space,supportsDelta)
    }
  }
  return data
}
const ownerKey='first-sync-owner'
async function reserve(space:string){
  // The native store and the IndexedDB transaction both use insert-if-absent.
  await setting(ownerKey,space)
  return await load<string>(ownerKey,'')===space
}
export async function connect(pair:[string,string]){
  if(validKey(pair[1])&&pair[0]!==cloudEndpoint)throw Error('云清单密钥仅可连接官网服务')
  if(native&&pair[1]&&!pair[0])throw Error('请填写同步服务地址')
  if(pair[0]||pair[1]){
    const remote=await request(undefined,pair)
    checkItems(remote.items)
    if(pair[0]===cloudEndpoint&&validKey(pair[1])){
      const space=deviceScope(remote.workspace)
      await reserve(space)
      await setting(space+'first-import',true)
    }
  }
  await session(pair)
}
export async function connectMerged(token:string,select:Select,active:()=>boolean){
  if(!validKey(token)||connection[0])throw Error('请先退出已连接的账号')
  const pair:Pair=[cloudEndpoint,token]
  try{
    const remote=await request(undefined,pair)
    checkItems(remote.items)
    const space=deviceScope(remote.workspace)
    const marker=space+'first-import'
    const policy=firstPolicy(await load(ownerKey,''),space,await load(marker,false),remote.revision>0&&!remote.items.length)
    if(policy==='merge'){
      const local=await localSnapshot()
      const result=await mergeFirst(local.items,remote.items,select)
      if(!active())throw Error('登录已取消')
      if(result.changed){
        const body=changeBody(result.items,remote.revision,crypto.randomUUID())
        if(local.revision!==(await localSnapshot()).revision)throw Error('本机清单已变更，请重新登录合并')
        // Reserve the device before upload. A lost response cannot transfer the same local list to another account.
        if(!await reserve(space))throw Error('本机已连接其他账号，已停止自动合并')
        if(!active())throw Error('登录已取消')
        await request(body,pair)
      }else await reserve(space)
    }else if(policy==='skip')await reserve(space)
    if(!active())throw Error('登录已取消')
    await setting(marker,true)
    await session(pair)
  }catch(e){
    if(e instanceof Error&&e.message==='stale')throw Error('云端刚刚有修改，请重新登录合并。本机内容已保留。')
    throw e
  }
}
export async function localSnapshot(){
  const result=androidApp?await offlineRead(-1):await invoke<Snap>('snapshot',{known:-1})
  if(!result)throw Error('未找到本机清单')
  checkItems(result.items)
  return result
}
export async function seedEmptyServer(source:Snap){
  if((!native&&!androidApp)||!connection[0]||!connection[1])throw Error('请先连接已认证的同步服务')
  if(source.revision!==(await localSnapshot()).revision)throw Error('本机清单发生变化，请重新确认')
  if(!source.items.length)throw Error('本机清单为空')
  try{return await request(changeBody(source.items,0,crypto.randomUUID()))}
  catch(e){if(String(e).includes('stale'))throw Error('服务器已有内容，未覆盖任何数据');throw e}
}
export async function read(known:number):Promise<Snap|null>{
  const snap=offline&&!connection[0]?await offlineRead(known):native&&!connection[0]?await invoke<Snap|null>('snapshot',{known}):await request(undefined,connection,known)
  if(!snap||snap.revision===known)return null
  checkItems(snap.items)
  return snap
}
export async function save(items:SyncItem[],base:number,op:string,ancestor?:SyncItem[]){
  const body=payload(items,base,op,(usingCloud()&&supportsDelta||emailWeb)?ancestor:undefined)
  if(offline&&!connection[0])return offlineSave(items,base,op)
  if(native&&!connection[0])return invoke<number>('commit',{body})
  return (await request(body)).revision
}
export async function picture(file:File,size:number){
  const img=new Image(),url=URL.createObjectURL(file)
  try{
    img.src=url;await img.decode()
    const s=Math.min(1,size/Math.max(img.width,img.height))
    const canvas=document.createElement('canvas')
    canvas.width=Math.max(1,Math.round(img.width*s));canvas.height=Math.max(1,Math.round(img.height*s))
    canvas.getContext('2d')!.drawImage(img,0,0,canvas.width,canvas.height)
    return canvas.toDataURL(size>200?'image/jpeg':'image/png',0.85).split(',')[1]
  }finally{URL.revokeObjectURL(url)}
}
export const imageURI=(bytes:string)=>'data:image/'+(bytes.startsWith('/9j/')?'jpeg':'png')+';base64,'+bytes

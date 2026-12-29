import {useEffect,useMemo,useState,type ReactNode} from 'react'
import {Check,ImagePlus,Pencil,RotateCcw} from 'lucide-react'
import {bridgeRequest,type AndroidBridge} from './devices.ts'
import {Files} from './components.tsx'
import * as io from './io.ts'

export type PresetAvatar={id:string;label:string;from:string;to:string;icon:ReactNode}
export const PRESET_AVATARS:PresetAvatar[]=[
 {id:'ocean',label:'星澜',from:'#3b82f6',to:'#1d4ed8',icon:
  <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 9l3.3 9.7L37 22l-9.7 3.3L24 35l-3.3-9.7L11 22l9.7-3.3Z" fill="#fff" fillOpacity=".94"/><circle cx="35.5" cy="12.5" r="2.2" fill="#fff" fillOpacity=".78"/></svg>},
 {id:'mint',label:'晨雾',from:'#2dd4bf',to:'#0f766e',icon:
  <svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="31.5" cy="15" r="4.5" fill="#fff" fillOpacity=".86"/><path d="M8 35l9.5-13 6.5 8 5.2-6L40 35Z" fill="#fff" fillOpacity=".93"/></svg>},
 {id:'sunset',label:'暮光',from:'#fb923c',to:'#e11d48',icon:
  <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M13 28a11 11 0 0 1 22 0Z" fill="#fff" fillOpacity=".94"/><rect x="9" y="30.5" width="30" height="2.8" rx="1.4" fill="#fff" fillOpacity=".82"/><rect x="14" y="35.5" width="20" height="2.4" rx="1.2" fill="#fff" fillOpacity=".56"/></svg>},
 {id:'lavender',label:'月眠',from:'#a78bfa',to:'#6d28d9',icon:
  <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M29.8 11.5a12.5 12.5 0 1 0 6.7 19.6 10 10 0 0 1-6.7-19.6Z" fill="#fff" fillOpacity=".95"/><circle cx="32.5" cy="15" r="1.9" fill="#fff" fillOpacity=".82"/><circle cx="36.5" cy="20.5" r="1.3" fill="#fff" fillOpacity=".66"/></svg>},
 {id:'forest',label:'青苔',from:'#4ade80',to:'#15803d',icon:
  <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 36V22" stroke="#fff" strokeWidth="2.8" strokeLinecap="round" fill="none"/><path d="M24 27C16 27 12 20 13 13c7 0 12 4 11 14Z" fill="#fff" fillOpacity=".94"/><path d="M24 24c0-7 5-11 12-11 1 7-4 12-12 11Z" fill="#fff" fillOpacity=".76"/></svg>},
 {id:'peach',label:'桃云',from:'#fda4af',to:'#db2777',icon:
  <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M16 32h16.5a6.5 6.5 0 0 0 .8-12.9A8.8 8.8 0 0 0 16.4 18a6.2 6.2 0 0 0-.4 14Z" fill="#fff" fillOpacity=".94"/></svg>},
 {id:'amber',label:'焙茶',from:'#f59e0b',to:'#b45309',icon:
  <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M14 21h16v8a7 7 0 0 1-7 7h-2a7 7 0 0 1-7-7v-8Z" fill="#fff" fillOpacity=".94"/><path d="M30 23h2.5a3.5 3.5 0 0 1 0 7H30" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round"/><path d="M19 16.5c0-1.5 1.5-2 1.5-3.5M24 16.5c0-1.5 1.5-2 1.5-3.5" fill="none" stroke="#fff" strokeWidth="2.1" strokeLinecap="round" strokeOpacity=".8"/></svg>},
 {id:'cat',label:'墨喵',from:'#475569',to:'#1e293b',icon:
  <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M14 21l2.2-8.5 6.5 5h2.6l6.5-5L34 21a10.5 10.5 0 0 1 1 4.5c0 6.1-5 10.5-11 10.5S13 31.6 13 25.5c0-1.6.3-3.1 1-4.5Z" fill="#fff" fillOpacity=".93"/><circle cx="20" cy="25.5" r="1.7" fill="#1e293b"/><circle cx="28" cy="25.5" r="1.7" fill="#1e293b"/><path d="M22.2 29.2q1.8 1.5 3.6 0" fill="none" stroke="#1e293b" strokeWidth="1.6" strokeLinecap="round"/></svg>}
]

export type AvatarChoice={kind:'default'}|{kind:'preset';id:string}|{kind:'photo';data:string}
type CustomProfile={name:string;avatar:AvatarChoice}
const EMPTY:CustomProfile={name:'',avatar:{kind:'default'}}
const presetById=new Map(PRESET_AVATARS.map(p=>[p.id,p]))

function parseCustom(raw:unknown):CustomProfile{
 if(!raw||typeof raw!=='object')return EMPTY
 const r=raw as Record<string,unknown>
 const name=typeof r.name==='string'?r.name.slice(0,24):''
 const av=r.avatar as Record<string,unknown>|undefined
 if(av?.kind==='preset'&&typeof av.id==='string'&&presetById.has(av.id))return {name,avatar:{kind:'preset',id:av.id}}
 if(av?.kind==='photo'&&typeof av.data==='string'&&/^[A-Za-z0-9+/]+=*$/.test(av.data)&&av.data.length<1200000)return {name,avatar:{kind:'photo',data:av.data}}
 return {name,avatar:{kind:'default'}}
}

export function useAndroidProfile(bridge:AndroidBridge|undefined,key:string){
 const profile=useMemo(()=>{
   if(!bridge||!key)return null
   try{
     const {provider,name,hint,photo}:Record<string,unknown>=JSON.parse(bridge.currentProfile())
     if((provider!=='Google'&&provider!=='邮箱')||typeof name!=='string'||typeof hint!=='string')return null
     return {provider,name,hint,hasPhoto:provider==='Google'&&!!photo}
   }catch{return null}
 },[bridge,key])
 const [image,setImage]=useState<{profile:typeof profile,src:string}|null>(null)
 const storageKey=profile?.hint?'android-profile:'+profile.hint.trim().toLowerCase():''
 const [customState,setCustomState]=useState<{key:string;data:CustomProfile}|null>(null)

 useEffect(()=>{
   if(!bridge||!profile?.hasPhoto){setImage(null);return}
   let cancelled=false
   bridgeRequest(id=>bridge.avatar(id)).then(({status,data})=>{
     if(!cancelled&&status===200&&typeof data?.src==='string'&&/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(data.src)){
       setImage({profile,src:data.src})
     }
   }).catch(()=>{})
   return ()=>{cancelled=true}
 },[bridge,profile])

 useEffect(()=>{
   if(!storageKey){setCustomState(null);return}
   let cancelled=false
   io.load<unknown>(storageKey,null).then(raw=>{
     if(!cancelled)setCustomState({key:storageKey,data:parseCustom(raw)})
   }).catch(()=>{if(!cancelled)setCustomState({key:storageKey,data:EMPTY})})
   return ()=>{cancelled=true}
 },[storageKey])

 const custom=customState?.key===storageKey?customState.data:EMPTY
 async function saveCustom(next:CustomProfile){
   if(!storageKey)throw Error('请先登录后再设置资料')
   const clean=parseCustom(next)
   await io.setting(storageKey,clean)
   setCustomState({key:storageKey,data:clean})
 }
 if(!profile)return null
 const displayName=custom.name.trim()||profile.name.trim()||profile.hint||'我的账号'
 return {
   ...profile,
   src:image?.profile===profile?image.src:'',
   customName:custom.name,
   avatar:custom.avatar,
   displayName,
   saveCustom
 }
}

export type AndroidProfile=ReturnType<typeof useAndroidProfile>

export function AccountAvatar({account}:{account:NonNullable<AndroidProfile>}){
 const [failed,hide]=useState('')
 if(account.avatar.kind==='photo'){
   const src=io.imageURI(account.avatar.data)
   if(failed!==src)return <i className="ah-avatar" aria-hidden="true"><img src={src} alt="" onError={()=>hide(src)}/></i>
 }
 if(account.avatar.kind==='preset'){
   const preset=presetById.get(account.avatar.id)
   if(preset)return <i className="ah-avatar ah-avatar-preset" aria-hidden="true" style={{background:`linear-gradient(135deg,${preset.from},${preset.to})`}}>{preset.icon}</i>
 }
 const initial=Array.from(account.displayName||account.hint||account.provider)[0]||'U'
 return <i className="ah-avatar" aria-hidden="true">
   {account.src&&failed!==account.src
    ?<img src={account.src} alt="" onError={()=>hide(account.src)}/>
    :initial.toLocaleUpperCase()}
 </i>
}

export function AndroidProfileEditor({account,warn,tell}:{account:NonNullable<AndroidProfile>;warn:(e:unknown)=>void;tell:(msg:string)=>void}){
 const [open,setOpen]=useState(false)
 const [draftName,setDraftName]=useState(account.customName)
 const [saving,setSaving]=useState(false)
 useEffect(()=>{setDraftName(account.customName)},[account.customName])

 async function apply(next:CustomProfile,msg:string){
   if(saving)return
   setSaving(true)
   try{await account.saveCustom(next);tell(msg)}
   catch(e){warn(e)}
   finally{setSaving(false)}
 }
 if(!open){
   return <button type="button" className="soft ah-edit-profile-btn" onClick={()=>setOpen(true)}><Pencil/>编辑昵称与头像</button>
 }
 return <div className="ah-profile-editor">
   <label>昵称
     <span className="ah-nick-row">
       <input type="text" maxLength={24} value={draftName} placeholder="输入你想显示的名字"
         onChange={e=>setDraftName(e.target.value)} disabled={saving}/>
       <button type="button" className="primary" disabled={saving||draftName.trim()===account.customName.trim()}
         onClick={()=>void apply({name:draftName.trim(),avatar:account.avatar},draftName.trim()?'已更新昵称':'已恢复显示邮箱')}>保存</button>
     </span>
   </label>
   <div className="ah-avatar-section">
     <span className="ah-section-label">选择默认头像</span>
     <div className="ah-preset-grid" role="group" aria-label="默认头像">
       {PRESET_AVATARS.map(preset=>{
         const selected=account.avatar.kind==='preset'&&account.avatar.id===preset.id
         return <button type="button" key={preset.id} className={'ah-preset-item'+(selected?' selected':'')}
           aria-label={preset.label} aria-pressed={selected} disabled={saving}
           onClick={()=>void apply({name:account.customName,avatar:{kind:'preset',id:preset.id}},'已更换头像')}>
           <span className="ah-avatar ah-avatar-preset" style={{background:`linear-gradient(135deg,${preset.from},${preset.to})`}}>
             {preset.icon}
             {selected&&<b className="ah-preset-check"><Check/></b>}
           </span>
           <small>{preset.label}</small>
         </button>
       })}
     </div>
     <div className="ah-avatar-actions">
       <Files accept="image/*" onPick={file=>void io.picture(file,256).then(data=>apply({name:account.customName,avatar:{kind:'photo',data}},'已从相册更新头像')).catch(warn)}>
         <ImagePlus/>从相册选择
       </Files>
       {account.avatar.kind!=='default'&&<button type="button" className="smalllink" disabled={saving}
         onClick={()=>void apply({name:account.customName,avatar:{kind:'default'}},'已恢复默认头像')}>
         <RotateCcw/>恢复默认
       </button>}
     </div>
   </div>
   <div className="ah-editor-foot">
     <small>昵称与头像保存在本机，优先显示昵称。</small>
     <button type="button" className="smalllink" onClick={()=>setOpen(false)}>收起</button>
   </div>
 </div>
}

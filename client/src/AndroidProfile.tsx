import {useEffect,useMemo,useRef,useState,type ReactNode,type PointerEvent as ReactPointerEvent} from 'react'
import {Camera,Check,ChevronLeft,ImagePlus,LogOut,RotateCcw,ZoomIn} from 'lucide-react'
import {bridgeRequest,type AndroidBridge} from './devices.ts'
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

// WeChat-style square+circle interactive avatar cropper (drag to pan, pinch or slider to zoom)
function AvatarCropper({url,onCancel,onError,onConfirm}:{url:string;onCancel:()=>void;onError:()=>void;onConfirm:(base64:string)=>void}){
 const CROP=264
 const imgRef=useRef<HTMLImageElement>(null)
 const pointers=useRef(new Map<number,{x:number;y:number}>())
 const pinchStart=useRef<{dist:number;zoom:number}|null>(null)
 const [nat,setNat]=useState<{w:number;h:number}|null>(null)
 const [zoom,setZoom]=useState(1)
 const [offset,setOffset]=useState({x:0,y:0})

 const baseScale=nat?Math.max(CROP/nat.w,CROP/nat.h):1
 function clamp(x:number,y:number,z:number){
   if(!nat)return {x:0,y:0}
   const maxX=Math.max(0,(nat.w*baseScale*z-CROP)/2)
   const maxY=Math.max(0,(nat.h*baseScale*z-CROP)/2)
   return {x:Math.max(-maxX,Math.min(maxX,x)),y:Math.max(-maxY,Math.min(maxY,y))}
 }
 function applyZoom(next:number){
   const z=Math.max(1,Math.min(3.5,next))
   setZoom(z)
   setOffset(prev=>clamp(prev.x,prev.y,z))
 }
 function onPointerDown(e:ReactPointerEvent<HTMLDivElement>){
   e.currentTarget.setPointerCapture(e.pointerId)
   pointers.current.set(e.pointerId,{x:e.clientX,y:e.clientY})
   if(pointers.current.size===2){
     const [a,b]=[...pointers.current.values()]
     pinchStart.current={dist:Math.hypot(a.x-b.x,a.y-b.y)||1,zoom}
   }
 }
 function onPointerMove(e:ReactPointerEvent<HTMLDivElement>){
   const prev=pointers.current.get(e.pointerId)
   if(!prev)return
   pointers.current.set(e.pointerId,{x:e.clientX,y:e.clientY})
   if(pointers.current.size===2&&pinchStart.current){
     const [a,b]=[...pointers.current.values()]
     const dist=Math.hypot(a.x-b.x,a.y-b.y)||1
     applyZoom(pinchStart.current.zoom*(dist/pinchStart.current.dist))
   }else if(pointers.current.size===1){
     const dx=e.clientX-prev.x,dy=e.clientY-prev.y
     setOffset(cur=>clamp(cur.x+dx,cur.y+dy,zoom))
   }
 }
 function onPointerUp(e:ReactPointerEvent<HTMLDivElement>){
   pointers.current.delete(e.pointerId)
   if(pointers.current.size<2)pinchStart.current=null
 }
 function confirm(){
   const img=imgRef.current
   if(!img||!nat)return
   const out=320
   const canvas=document.createElement('canvas')
   canvas.width=out;canvas.height=out
   const ctx=canvas.getContext('2d')!
   ctx.fillStyle='#fff';ctx.fillRect(0,0,out,out)
   const scale=baseScale*zoom
   const drawW=nat.w*scale
   const drawH=nat.h*scale
   const sx=((drawW-CROP)/2-offset.x)/scale
   const sy=((drawH-CROP)/2-offset.y)/scale
   const sw=CROP/scale
   const sh=CROP/scale
   ctx.drawImage(img,sx,sy,sw,sh,0,0,out,out)
   onConfirm(canvas.toDataURL('image/jpeg',0.88).split(',')[1])
 }
 const drawW=nat?nat.w*baseScale*zoom:CROP
 const drawH=nat?nat.h*baseScale*zoom:CROP
 return <div className="ah-cropper" role="dialog" aria-modal="true" aria-label="裁剪头像">
   <div className="ah-crop-head"><strong>移动和缩放</strong></div>
   <div className="ah-crop-stage" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
     <img ref={imgRef} src={url} alt="" draggable={false}
       onLoad={e=>{const el=e.currentTarget;setNat({w:el.naturalWidth||1,h:el.naturalHeight||1});setZoom(1);setOffset({x:0,y:0})}}
       onError={onError}
       style={{width:drawW,height:drawH,transform:`translate3d(calc(-50% + ${offset.x}px),calc(-50% + ${offset.y}px),0)`}}/>
     <div className="ah-crop-mask" aria-hidden="true">
       <div className="ah-crop-frame" style={{width:CROP,height:CROP}}/>
     </div>
   </div>
   <div className="ah-crop-zoom">
     <ZoomIn/>
     <input type="range" aria-label="缩放" min={1} max={3.5} step={0.02} value={zoom} onChange={e=>applyZoom(Number(e.target.value))}/>
     <span>{zoom.toFixed(1)}×</span>
   </div>
   <div className="ah-crop-foot">
     <button type="button" onClick={onCancel}>取消</button>
     <button type="button" className="ah-crop-ok" disabled={!nat} onClick={confirm}>使用头像</button>
   </div>
 </div>
}

export function AndroidProfilePage({account,syncLabel,busy,onBack,onLogout,warn,tell}:{
 account:NonNullable<AndroidProfile>;syncLabel:string;busy:boolean
 onBack:()=>void;onLogout:()=>void;warn:(e:unknown)=>void;tell:(msg:string)=>void
}){
 const [draftName,setDraftName]=useState(account.customName)
 const [saving,setSaving]=useState(false)
 const [cropUrl,setCropUrl]=useState('')
 const fileInput=useRef<HTMLInputElement>(null)
 useEffect(()=>{setDraftName(account.customName)},[account.customName])
 useEffect(()=>()=>{if(cropUrl)URL.revokeObjectURL(cropUrl)},[cropUrl])

 async function apply(next:CustomProfile,msg:string){
   if(saving)return
   setSaving(true)
   try{await account.saveCustom(next);tell(msg)}
   catch(e){warn(e)}
   finally{setSaving(false)}
 }
 function pickPhoto(file:File){
   if(file.type&&!file.type.startsWith('image/')){warn(Error('请选择图片文件'));return}
   if(cropUrl)URL.revokeObjectURL(cropUrl)
   setCropUrl(URL.createObjectURL(file))
 }
 return <div className="ah-subpage" role="region" aria-label="个人资料">
   <div className="ah-head ah-detail">
     <button className="ah-icon" aria-label="返回" onClick={onBack}><ChevronLeft/></button>
     <strong className="ah-subpage-title">个人资料</strong>
   </div>
   <div className="ah-scroll ah-profile-scroll">
     <div className="ah-profile-hero">
       <button type="button" className="ah-avatar-trigger" aria-label="从相册更换头像" onClick={()=>fileInput.current?.click()}>
         <AccountAvatar account={account}/>
         <span className="ah-cam-badge"><Camera/></span>
       </button>
       <strong dir="auto">{account.displayName}</strong>
       <small>{account.hint||'邮箱账号'}</small>
       <input ref={fileInput} type="file" accept="image/*" hidden onChange={e=>{
         const f=e.target.files?.[0];if(f)pickPhoto(f);e.target.value=''
       }}/>
     </div>

     <section className="ah-list ah-form-card">
       <div className="ah-field-row">
         <span className="ah-field-label">昵称</span>
         <input type="text" maxLength={24} value={draftName} placeholder="输入昵称（优先显示）"
           onChange={e=>setDraftName(e.target.value)} disabled={saving}/>
         <button type="button" className="primary ah-save-nick" disabled={saving||draftName.trim()===account.customName.trim()}
           onClick={()=>void apply({name:draftName.trim(),avatar:account.avatar},draftName.trim()?'已更新昵称':'已恢复显示邮箱')}>保存</button>
       </div>
       <div className="ah-info-row">
         <span className="ah-field-label">邮箱</span>
         <span className="ah-info-val">{account.hint||'—'}</span>
       </div>
       <div className="ah-info-row">
         <span className="ah-field-label">同步</span>
         <span className="ah-info-val">{syncLabel}</span>
       </div>
     </section>

     <section className="ah-list ah-form-card ah-avatar-card">
       <div className="ah-avatar-card-head">
         <strong>选择头像</strong>
         <div className="ah-avatar-card-btns">
           <button type="button" className="soft" disabled={saving} onClick={()=>fileInput.current?.click()}><ImagePlus/>相册</button>
           {account.avatar.kind!=='default'&&<button type="button" className="smalllink" disabled={saving}
             onClick={()=>void apply({name:account.customName,avatar:{kind:'default'}},'已恢复默认头像')}><RotateCcw/>默认</button>}
         </div>
       </div>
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
       <small className="ah-local-hint">昵称与头像保存在本机，打开相册后可拖动和缩放裁剪。</small>
     </section>

     <button type="button" className="ah-list ah-logout-row" disabled={busy||saving} onClick={onLogout}>
       <LogOut/>退出登录
     </button>
   </div>
   {cropUrl&&<AvatarCropper url={cropUrl} onCancel={()=>setCropUrl('')}
     onError={()=>{setCropUrl('');warn(Error('无法读取所选图片，请换一张重试'))}}
     onConfirm={data=>{setCropUrl('');void apply({name:account.customName,avatar:{kind:'photo',data}},'已更新头像')}}/>}
 </div>
}

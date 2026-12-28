import {useEffect,useMemo,useState} from 'react'
import {bridgeRequest,type AndroidBridge} from './devices.ts'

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
 useEffect(()=>{
   if(!bridge||!profile?.hasPhoto){setImage(null);return}
   let cancelled=false
   bridgeRequest(id=>bridge.avatar(id)).then(({status,data})=>{
     if(!cancelled&&status===200&&typeof data?.src==='string'&&/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(data.src)){
       setImage({profile,src:data.src})
     }
   }).catch(()=>{}) // A failed photo request should never block sync.
   return ()=>{cancelled=true}
 },[bridge,profile])
 return profile?{...profile,src:image?.profile===profile?image.src:''}:null
}

export type AndroidProfile=ReturnType<typeof useAndroidProfile>
export function AccountAvatar({account}:{account:NonNullable<AndroidProfile>}){
 const [failed,hide]=useState('')
 const initial=Array.from(account.name||account.hint||account.provider)[0]
 return <i className="ah-avatar" aria-hidden="true">
   {account.src&&failed!==account.src
    ?<img src={account.src} alt="" onError={()=>hide(account.src)}/>
    :initial.toLocaleUpperCase()}
 </i>
}

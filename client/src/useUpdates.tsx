import {useEffect,useState,useRef} from 'react'
import {invoke} from '@tauri-apps/api/core'
import {Download,RefreshCw,X} from 'lucide-react'
import {version as desktopVersion} from '../package.json'
import {version as androidVersion} from '../../android/version.json'
import {androidApp,native,mac,preview,pin,setting,load,cloudAction} from './io.ts'
import {bridgeRequest} from './devices.ts'
import {latest,notifyFor,type Release} from './updates.ts'
export const version=androidApp||preview==='android'?androidVersion:desktopVersion
const enabled=!!androidApp||native&&!preview&&!pin
const every=8*3600000
function useUsage(){
 const [consent,set]=useState<boolean|null>(null)
 const [message,report]=useState('')
 const sending=useRef(false)
 useEffect(()=>{if(enabled)void load('usage-consent',false).then(v=>set(v===true)).catch(()=>report('无法读取统计偏好'))},[])
 useEffect(()=>{
   if(!enabled||!consent)return
   let stopped=false
   async function sample(){
     if(stopped||sending.current||document.hidden)return
     sending.current=true
     try{
       const key=new Date().toISOString().slice(0,10)+'/'+version
       if(await load('usage-sent','')===key)return
       let installation=await load('usage-install','')
       if(!installation){installation=crypto.randomUUID();await setting('usage-install',installation)}
       if(stopped||await load('usage-consent',false)!==true)return
       const reply=await cloudAction('usage',JSON.stringify({installation,version,platform:androidApp?'Android':mac?'macOS':'Windows'}))
       if(!stopped&&reply.status===200)await setting('usage-sent',key)
     }catch{/* Offline use must never depend on analytics. */}finally{sending.current=false}
   }
   const send=()=>void sample()
   send()
   const timer=setInterval(send,3600000)
   document.addEventListener('visibilitychange',send)
   return ()=>{stopped=true;clearInterval(timer);document.removeEventListener('visibilitychange',send)}
 },[consent])
 async function toggle(){
   const next=!consent
   try{
     await setting('usage-consent',next)
     set(next);report('')
     if(!next)await setting('usage-install','')
   }catch{report('无法保存统计偏好，请重试')}
 }
 return <><label className="line"><input type="checkbox" checked={consent===true} disabled={consent===null} onChange={()=>void toggle()}/>分享版本使用统计</label>
   <small>自愿开启。每个版本每日发送一次随机安装编号、平台和版本，用于统计活跃和升级。关闭后停止发送并清除本机统计编号。{message}</small></>
}
async function feed(github:boolean){
 if(native)return invoke('check_release',{github})
 const res=await bridgeRequest(id=>androidApp!.service(id,github?'github':'site',''))
 return res.status===200?res.data:null
}
export function useUpdates(){
 const usage=useUsage()
 const [release,show]=useState<Release|null>(null),[status,say]=useState(''),[busy,setBusy]=useState(false)
 const running=useRef(false),last=useRef(0)
 async function check(manual=false){
   if(!enabled||running.current)return
   running.current=true;setBusy(true);say('')
   try{
     const [site,repo,skip]=await Promise.all([feed(false).catch(()=>null),feed(true).catch(()=>null),load('skip-release','').catch(()=>'')])
     const best=latest(site,repo,androidApp?'apk':mac?'mac':'win')
     last.current=best?Date.now():Date.now()-every+900000
     if(!best){say('暂时无法检查更新，请稍后重试');return}
     if(notifyFor(best,version,skip,manual)){
       show(best);say('可更新至 '+best.version)
     }else{
       show(null);say(best.version===skip?'已忽略 '+skip:'当前已是最新版本')
     }
   }finally{running.current=false;setBusy(false)}
 }
 useEffect(()=>{
   if(!enabled)return
   const auto=()=>{if(!document.hidden&&Date.now()-last.current>=every)void check()}
   const first=setTimeout(auto,1200),timer=setInterval(auto,15*60000)
   window.addEventListener('focus',auto);window.addEventListener('online',auto)
   document.addEventListener('visibilitychange',auto)
   return ()=>{clearTimeout(first);clearInterval(timer);window.removeEventListener('focus',auto);window.removeEventListener('online',auto);document.removeEventListener('visibilitychange',auto)}
 },[])
 async function open(){
   if(!release)return
   try{
     if(native)await invoke('open_release',{github:release.github})
     else androidApp!.openRelease(release.github)
   }catch{say('打开失败，请访问官网手动下载')}
 }
 const notice=enabled&&release&&<div className="updateNotice" role="status"><Download/><strong>发现新版本 {release.version}</strong>
  <button onClick={open}>去下载</button><button onClick={()=>{void setting('skip-release',release.version).catch(()=>say('无法保存偏好'));show(null);say('已忽略 '+release.version)}}>跳过此版</button>
  <button aria-label="稍后提醒" title="稍后提醒" onClick={()=>show(null)}><X/></button></div>
 const controls=enabled&&<><div className="line wrap"><button className="soft" disabled={busy} onClick={()=>void check(true)}><RefreshCw/>{busy?'检查中…':'检查更新'}</button>
  {release&&<button className="primary" onClick={open}>下载 {release.version}</button>}<span role="status">{status}</span></div>
  <small>启动时和使用期间每 8 小时检查官网与 GitHub。仅提示，不自动安装。</small>{usage}</>
 const simpleControls=enabled&&<div className="ah-version-card">
  <div className="ah-version-row"><span>当前版本</span><strong>{version}</strong></div>
  <div className="ah-version-row"><span>最新版本</span><strong role="status">{busy?'正在检查…':release?release.version:status||'尚未检查'}</strong></div>
  <div className="ah-version-actions">
   <button type="button" className="soft" disabled={busy} onClick={()=>void check(true)}><RefreshCw/>{busy?'检查中…':'检查更新'}</button>
   {release&&<button type="button" className="primary" onClick={open}><Download/>下载更新 {release.version}</button>}
  </div>
 </div>
 return {notice,controls,simpleControls}
}

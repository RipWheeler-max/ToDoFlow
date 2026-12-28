import {useEffect,useMemo,useState} from 'react'
import {agendaGroups,dueItems,type TaskTree} from './androidLists.ts'
import {today} from './model.ts'

// Rebuild the task list only on a tree change or a local day boundary.
// The minute tick updates time-sensitive labels, including after sleep.
export function useAgenda(tree:TaskTree,enabled=true){
 const [now,setNow]=useState(()=>new Date())
 useEffect(()=>{
  if(!enabled)return
  let timer:number
  const refresh=()=>{
   clearTimeout(timer)
   if(document.hidden)return
   const date=new Date()
   setNow(prev=>Math.floor(prev.getTime()/60000)===Math.floor(date.getTime()/60000)&&prev.getTimezoneOffset()===date.getTimezoneOffset()?prev:date)
   timer=window.setTimeout(refresh,60000-date.getTime()%60000+30)
  }
  refresh()
  document.addEventListener('visibilitychange',refresh)
  window.addEventListener('focus',refresh)
  return ()=>{
    clearTimeout(timer)
    document.removeEventListener('visibilitychange',refresh)
    window.removeEventListener('focus',refresh)
  }
 },[enabled])
 const day=today(now)
 const due=useMemo(()=>enabled?dueItems(tree,now):[],[tree,day,enabled])
 const sections=useMemo(()=>agendaGroups(due,now),[due,now])
 return {now,due,sections}
}

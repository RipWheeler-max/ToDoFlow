import {groups,statusOf,today,deadline,type Item,type Parent,tree} from './model.ts'

export type AndroidPage='projects'|'today'|'search'|'settings'
export type TaskTree=ReturnType<typeof tree>
export type ListEntry={item:Item,depth:number,open:boolean,count:number,completed:number}

// Keep view-only expansion out of the synced tree. Deep descendants keep their
// real parents even when the indentation is capped on a narrow display.
export function outlineRows(t:TaskTree,parent:Parent,group:number,hideDone:boolean,folded:ReadonlySet<string>){
 const result:ListEntry[]=[]
 function visit(id:Parent,depth:number){
  const children=t.children(id)
  const shown=id?children.filter(n=>!n.done).concat(hideDone?[]:children.filter(n=>n.done))
    :children.filter(n=>statusOf(n)===groups[group])
  for(const item of shown){
   const direct=t.children(item.id),completed=direct.filter(n=>n.done).length
   const open=!!id&&!folded.has(item.id)
   result.push({item,depth,open,count:direct.length,completed})
   if(open&&direct.length)visit(item.id,depth+1)
  }
 }
 visit(parent,0)
 return result
}
export function dueItems(t:TaskTree,now:Date){
 const date=today(now)
 return t.rows.filter(n=>{
  if(n.done||!n.deadline||n.deadline.slice(0,10)>date)return false
  const path=t.path(n.id)
  return !path[0].paused&&!path.some(p=>p.deleted)
 }).sort((a,b)=>a.deadline!.localeCompare(b.deadline!)||a.rank-b.rank)
}
export function agendaGroups(items:Item[],now:Date){
 const late:Item[]=[],today:Item[]=[]
 for(const item of items){
  if(!item.deadline)continue
  const list=deadline(item.deadline,now).late?late:today
  list.push(item)
 }
 return [{label:'已逾期',items:late},{label:'今天到期',items:today}]
}
export function findItems(t:TaskTree,term:string){
 const text=term.trim().toLowerCase()
 return text?t.rows.filter(n=>t.active(n.id)&&(n.title+'\n'+n.note).toLowerCase().includes(text)):[]
}
export function expandPath(t:TaskTree,id:string,folded:ReadonlySet<string>){
 const next=new Set(folded)
 for(const n of t.path(id))next.delete(n.id)
 return next
}

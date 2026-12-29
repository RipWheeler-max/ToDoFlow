import {groups,isTodoBox,TODO_ID,statusOf,today,deadline,type Item,type Parent,tree} from './model.ts'

export type AndroidPage='todo'|'projects'|'today'|'mine'
export type TaskTree=ReturnType<typeof tree>
export type ListEntry={item:Item,depth:number,open:boolean,count:number,completed:number}

// Count actionable leaves once. Folding groups and hiding completed rows
// must not change the progress shown on a project or branch.
export function leafProgress(t:TaskTree,id:string){
 let count=0,done=0
 function visit(item:Item){
  const children=t.children(item.id)
  if(children.length)children.forEach(visit)
  else {count++;if(item.done)done++}
 }
 t.children(id).forEach(visit)
 return {count,done}
}

// Keep view-only expansion out of the synced tree. Deep descendants keep their
// real parents even when the indentation is capped on a narrow display.
export function outlineRows(t:TaskTree,parent:Parent,group:number,hideDone:boolean,folded:ReadonlySet<string>){
 const result:ListEntry[]=[]
 function visit(id:Parent,depth:number){
  const children=t.children(id)
  const shown=id?children.filter(n=>!n.done).concat(hideDone?[]:children.filter(n=>n.done))
    :children.filter(n=>!isTodoBox(n)&&statusOf(n)===groups[group])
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
export function todoItems(t:TaskTree,completed=false){
 return t.children(TODO_ID).filter(n=>!!n.done===completed)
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
export function expandPath(t:TaskTree,id:string,folded:ReadonlySet<string>){
 const next=new Set(folded)
 for(const n of t.path(id))next.delete(n.id)
 return next
}

import {CalendarDays,Check,ChevronRight,SquarePen,X} from 'lucide-react'
import {deadline,type Item} from './model.ts'
import type {TaskTree} from './androidLists.ts'
import type {useAgenda} from './useAgenda.ts'
import './today.css'

type Props={
 tree:TaskTree; agenda:ReturnType<typeof useAgenda>; busy:boolean
 onToggle:(item:Item)=>void; onLocate:(item:Item)=>void
 onEdit:(item:Item)=>void; onClose:()=>void
}
export function Today({tree,agenda:{now,sections,due},busy,onToggle,onLocate,onEdit,onClose}:Props){
 return <section className="todayView" aria-label="今天">
  <div className="todayContent">
   <header>
    <div className="grow"><p>{now.getMonth()+1}月{now.getDate()}日　星期{'日一二三四五六'[now.getDay()]}</p>
     <h1>今天 <span>{due.length}</span></h1></div>
    <button className="icon" onClick={onClose} title="返回项目" aria-label="返回项目"><X/></button>
   </header>
   {!due.length&&<div className="todayEmpty"><Check/><strong>今天没有到期任务</strong><p>给项目或子项设置截止日期，就能在这里看到今天到期和已逾期的事项。</p></div>}
   {sections.map(({label,items},i)=>items.length>0&&<section key={label} className={i?'dueGroup':'dueGroup overdue'}>
    <h2>{label}<span>{items.length}</span></h2>
    {items.map(n=>{
     const path=tree.path(n.id).slice(0,-1).map(p=>p.title).join(' › ')||'我的项目'
     return <div className="todayRow" key={n.id}>
      <button disabled={busy} className="check" aria-label={'完成 '+n.title} onClick={()=>onToggle(n)}/>
      <button className="todayTarget grow" title={'在项目中查看 · '+path} onClick={()=>onLocate(n)}>
       <span className="grow"><b>{n.title}</b><small>{path}</small></span>
       <time dateTime={n.deadline!}><CalendarDays/>{deadline(n.deadline!,now).label.replace('已逾期 · ','')}</time><ChevronRight/>
      </button>
      <button className="icon" aria-label={'编辑 '+n.title} title="编辑任务及截止日期" disabled={busy} onClick={()=>onEdit(n)}><SquarePen/></button>
     </div>
    })}
   </section>)}
  </div>
 </section>
}

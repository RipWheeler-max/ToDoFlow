import {useState,useEffect,useLayoutEffect,useMemo,useRef,type ReactNode,type CSSProperties,type MouseEvent} from 'react'
import {ArrowLeft,CalendarDays,ChevronDown,ChevronRight,ChevronsDownUp,ChevronsUpDown,Cloud,CloudCheck,Clock3,Database,Ellipsis,FolderOpen,GripVertical,Layers,Palette,Plus,Redo2,RefreshCw,Search,Settings,Sparkles,Trash2,Undo2,X} from 'lucide-react'
import {groups,statusOf,deadline,type Action,type Item,type Parent} from './model.ts'
import {outlineRows,dueItems,findItems,expandPath,type ListEntry,type TaskTree,type AndroidPage} from './androidLists.ts'
import {dragCard} from './drag.ts'
import {Badge,colors} from './components.tsx'
import type {useWorkspace} from './workspace.ts'
import './android.css'

type HomeProps={
 w:ReturnType<typeof useWorkspace>;t:TaskTree;selected:Parent;group:number;page:AndroidPage
 switchPage:(page:AndroidPage)=>void;open:(kind:string,id?:Parent)=>void
 jump:(id:Parent)=>void;add:(id:Parent)=>void;menu:(e:MouseEvent,n:Item)=>void
 circle:(n:Item)=>ReactNode;action:(a:Action)=>Promise<void>;sorting:boolean;sort:(s:boolean)=>void
 flash:string;locate:(n:Item)=>void;notice:ReactNode;connected:boolean;canLogin:boolean
}
const destinations=[
 ['projects','项目',FolderOpen],['today','今天',CalendarDays],['search','搜索',Search],['settings','设置',Settings]
] as const
function Empty({title,help,kind}:{title:string;help:string;kind:'list'|'today'|'search'}){
 return <div className="ah-empty">
  {kind==='list'?<svg className="ah-illustration" viewBox="0 0 164 120" aria-hidden="true">
    <ellipse cx="83" cy="104" rx="61" ry="6" fill="currentColor" opacity=".08"/>
    <path d="M22 45Q22 36 32 36H64L76 46H131Q141 46 141 56L135 95Q134 101 127 101H34Q26 101 25 92Z" fill="currentColor" opacity=".35"/>
    <g transform="rotate(8 86 60)"><rect x="49" y="15" width="77" height="81" rx="9" fill="var(--surface)" stroke="currentColor" strokeWidth="2"/>
    <path d="M61 35l4 4 7-9M61 51l4 4 7-9M80 35h31M80 51h22" stroke="currentColor" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round"/></g>
    <path d="M21 68Q19 60 29 60H136Q146 60 144 69L136 96Q134 103 127 103H37Q29 103 27 96Z" fill="currentColor"/>
    <path d="M75 81h16" stroke="var(--surface)" strokeWidth="4" strokeLinecap="round"/>
    <path d="M18 12v14m-7-7h14M145 23v10m-5-5h10" stroke="#e9a950" fill="none" strokeWidth="3" strokeLinecap="round"/>
  </svg>:kind==='today'?<CalendarDays/>:<Search/>}
  <strong>{title}</strong><p>{help}</p>
 </div>
}

export function AndroidHome(props:HomeProps){
 const {w,t,selected,group,page,switchPage,open,jump,add,menu,circle,action,sorting,sort,flash,locate}=props
 const [term,query]=useState(''),[folded,fold]=useState<Set<string>>(()=>new Set())
 const [now,tick]=useState(()=>new Date())
 const scroll=useRef<HTMLDivElement>(null),lastScroll=useRef(new Map<string,number>())
 const focus=selected?t.index.get(selected):undefined
 const scope=page==='projects'?(selected||'group'+group):page
 const path=t.path(selected)
 const rows=useMemo(()=>outlineRows(t,selected,group,w.prefs.hideDone,folded),[t,selected,group,w.prefs.hideDone,folded])
 const counts=groups.map(g=>t.children(null).filter(n=>statusOf(n)===g).length)
 const due=useMemo(()=>dueItems(t,now),[t,now])
 const hits=useMemo(()=>findItems(t,term),[t,term])
 const kids=t.children(selected)
 const completed=kids.filter(n=>n.done).length
 const descendants=useMemo(()=>selected?t.below(selected):[],[t,selected])
 const branches=useMemo(()=>descendants.filter(n=>t.children(n.id).length),[t,descendants])
 const anyOpen=branches.some(n=>!folded.has(n.id))
 useEffect(()=>{
  const change=()=>tick(new Date())
  const interval=setInterval(change,60000)
  document.addEventListener('visibilitychange',change)
  return()=>{clearInterval(interval);document.removeEventListener('visibilitychange',change)}
 },[])
 useLayoutEffect(()=>{
  const list=scroll.current
  if(!list)return
  list.scrollTop=lastScroll.current.get(scope)||0
  const save=()=>lastScroll.current.set(scope,list.scrollTop)
  list.addEventListener('scroll',save)
  return()=>list.removeEventListener('scroll',save)
 },[scope])
 useLayoutEffect(()=>{
  if(!flash||!t.active(flash)||page!=='projects')return
  fold(prev=>expandPath(t,flash,prev))
  const id=requestAnimationFrame(()=>{
   const target=scroll.current?.querySelector<HTMLElement>('[data-item="'+flash+'"]')
   target?.scrollIntoView({block:'nearest'})
  })
  return()=>cancelAnimationFrame(id)
 },[flash,page,t])
 function toggleFold(id:string){
  fold(prev=>{const next=new Set(prev);if(prev.has(id))next.delete(id);else next.add(id);return next})
 }
 function allBranches(){
  fold(prev=>{
   const next=new Set(prev)
   for(const {id} of branches)if(anyOpen)next.add(id);else next.delete(id)
   return next
  })
 }
 function tab(key:AndroidPage){
  sort(false)
  if(key===page&&key==='projects'&&selected)jump(null)
  else if(key===page)scroll.current?.scrollTo({top:0,behavior:'smooth'})
  else switchPage(key)
 }
 const more=(n:Item)=><button className="ah-icon" aria-label={'更多 · '+n.title} onClick={e=>menu(e,n)}><Ellipsis/></button>
 const badge=(n:Item)=><Badge item={n} img={w.local.images[n.id]}/>
 function timestamp(n:Item){
  if(!n.deadline||n.done)return null
  const d=deadline(n.deadline,now)
  return <span className={'ah-time'+(d.late?' overdue':'')}><Clock3/>{d.label}</span>
 }
 function row({item:n,depth,count,completed:done,open:expanded}:ListEntry){
  const root=!n.parent, hasKids=count>0,canExpand=hasKids&&(!w.prefs.hideDone||count>done)
  const select=()=>root?jump(n.id):canExpand?toggleFold(n.id):open('edit',n.id)
  return <div key={n.id} className={'row ah-row'+(root?' ah-project':'')+(n.done?' ah-done':'')+(flash===n.id?' flash':'')}
    data-item={n.id} data-parent={n.parent||'root'} data-group={statusOf(n)}
    style={{'--depth':Math.min(depth,4),'--item-color':colors[n.color]} as CSSProperties}>
    {depth>0&&<span className="ah-indent" aria-hidden="true"/>}
    {circle(n)}
    <button className="ah-task" onClick={select} aria-label={root?'打开项目 '+n.title:canExpand?(expanded?'收起 ':'展开 ')+n.title:'编辑 '+n.title} aria-expanded={!root&&canExpand?expanded:undefined}>
     {(root||n.symbol||n.character||w.local.images[n.id])&&badge(n)}
     <span className="ah-copy">
      <span className="ah-name">{n.title}{!root&&canExpand&&(expanded?<ChevronDown/>:<ChevronRight/>)}</span>
      {hasKids&&<span className="ah-progress">{root&&<span className="ah-meter"><span style={{width:100*done/count+'%'}}/></span>}{done} / {count} 已完成</span>}
      {timestamp(n)}
     </span>
     {root&&<ChevronRight className="ah-enter"/>}
    </button>
    {sorting?<button className="ah-icon sortHandle" aria-label={'拖动排序 '+n.title} onPointerDown={e=>dragCard(e,n.id,action)} onClick={e=>menu(e,n)}><GripVertical/></button>:<>
     {!root&&depth+path.length+1<10&&<button className="ah-icon ah-child" aria-label={'给 '+n.title+' 添加子项'} onClick={()=>add(n.id)}><Plus/></button>}
     {more(n)}</>}
    {n.note&&!sorting&&<button className="ah-note" onClick={()=>open('note',n.id)}>{n.note}</button>}
  </div>
 }
 const sortButton=<button className="ah-sort" aria-pressed={sorting} onClick={()=>sort(!sorting)}>{sorting?'完成':'排序'}</button>
 const newButton=path.length<10&&<button className="ah-new" onClick={()=>add(selected)}><Plus/>{focus?'添加子项':'新建项目'}</button>
 const projects=<>
  {focus?<div key="project" className="ah-head">
   <button className="ah-icon" aria-label="返回我的项目" onClick={()=>jump(null)}><ArrowLeft/></button>
   <button className="ah-project-name" onClick={()=>open('edit',focus.id)}>{focus.title}</button>{newButton}{more(focus)}
  </div>:<div className="ah-head"><h1>我的项目</h1>{newButton}</div>}
  {focus?<div className="ah-tools">
   {circle(focus)}<span className="ah-stat">{completed} / {kids.length} 已完成</span>
   {!!branches.length&&<button className="ah-icon" aria-label={anyOpen?'全部收起':'全部展开'} onClick={allBranches}>{anyOpen?<ChevronsDownUp/>:<ChevronsUpDown/>}</button>}
   {(rows.length>1||sorting)&&sortButton}
  </div>:<div className="ah-tabs">
   {groups.map((g,i)=><button key={g} aria-pressed={i===group} onClick={()=>{sort(false);w.update({tab:i,selected:null})}}>{g}<span>{counts[i]>99?'99+':counts[i]}</span></button>)}
   {(rows.length>1||sorting)&&sortButton}
  </div>}
 </>
 function entry(n:Item){
  const route=t.path(n.id).slice(0,-1).map(x=>x.title).join(' › ')
  return <div className="ah-result" key={n.id}>
   {circle(n)}
   <button className="ah-task" onClick={()=>locate(n)}>
    <span className="ah-copy"><span className="ah-name">{n.title}</span>
    <small>{route||'我的项目'}</small>{timestamp(n)}</span>
    <ChevronRight className="ah-enter"/>
   </button>{more(n)}
  </div>
 }
 const isSearch=page==='search',isToday=page==='today'
 const hasProjects=counts.some(Boolean)
 const settingsRow=(kind:string,label:string,icon:ReactNode,extra='')=><button className="ah-setting" onClick={()=>open(kind)}>{icon}<span>{label}</span>{extra&&<small>{extra}</small>}<ChevronRight/></button>
 const settings=<>
   <section className="ah-group">
    {props.canLogin&&!props.connected&&settingsRow('account','立即登录 · 云同步',<Cloud/>)}
    {props.connected&&settingsRow('sync','我的云清单',<CloudCheck/>,w.error?'连接异常':w.busy?'保存中':'已连接')}
    {settingsRow('sync','同步与备份',<Database/>,props.connected?'':'仅本机')}
   </section>
   <section className="ah-group">
    {settingsRow('ai','AI 清单导入',<Sparkles/>)}
    {settingsRow('settings','外观与显示',<Palette/>)}
    {settingsRow('trash','已删除',<Trash2/>,String(t.trash.length))}
   </section>
   <section className="ah-group">
    <div className="ah-history"><button onClick={()=>w.history()}><Undo2/>撤销</button><button onClick={()=>w.history(true)}><Redo2/>重做</button></div>
    {settingsRow('versions','版本与更新',<RefreshCw/>,'0.4.0')}
   </section>
   <p className="ah-signature">ToDoFlow</p>
 </>
 return <div className="ah-shell">
  {page==='projects'?projects:<div className="ah-head"><h1>{isSearch?'搜索':isToday?'今天':'设置'}</h1>
    {isToday&&<span className="ah-date">{now.getMonth()+1}月{now.getDate()}日　周{'日一二三四五六'[now.getDay()]}</span>}
  </div>}
  {props.notice}
  {isSearch&&<div className="ah-search"><Search/><input type="search" aria-label="搜索项目、子项和备注" placeholder="搜索项目、子项和备注" autoFocus value={term} onChange={e=>{query(e.target.value);if(scroll.current)scroll.current.scrollTop=0}}/>{term&&<button className="ah-icon" aria-label="清空搜索" onClick={()=>query('')}><X/></button>}</div>}
  <div className="ah-scroll" ref={scroll} data-android-list="" data-parent={selected||'root'}>
   {page==='projects'?<>
    {path.length>1&&<div className="ah-trail">{path.slice(0,-1).map(n=><button key={n.id} onClick={()=>jump(n.id)}><Layers/>{n.title}<ChevronRight/></button>)}</div>}
    {focus&&(focus.note||focus.deadline)&&<button className="ah-description" onClick={()=>open('note',focus.id)}>{focus.note}{timestamp(focus)}</button>}
    {rows.length>0?<div className="ah-list">{rows.map(row)}</div>:
     <Empty kind="list" title={focus?(kids.length?'已隐藏完成项':path.length===10?'已到第十层':'还没有子项'):group?'暂无'+groups[group]+'的项目':hasProjects?'没有进行中的项目':'开始第一个项目'}
      help={focus?(kids.length?'可以在设置的「外观与显示」里取消隐藏。':path.length===10?'点上方标题，编辑这项任务。':'点右上角「添加子项」拆分任务。'):group?'在「进行中」管理其他项目。':hasProjects?'可以切换到其他分组，或在右上角新建项目。':'点右上角「新建项目」，写下你想做的事。'}/>}
   </>:isSearch?term.trim()?hits.length?<div className="ah-list">{hits.map(entry)}</div>:<Empty kind="search" title="没有找到匹配项" help="试试标题或备注里的其他关键词。"/>:<Empty kind="search" title="查找清单中的内容" help="输入关键词，直接定位到项目或子项。"/>:
   isToday?due.length?['已逾期','今天到期'].map((label,i)=>{
    const items=due.filter(n=>deadline(n.deadline!,now).late===(i===0))
    return items.length?<section key={label}><h2>{label} · {items.length}</h2><div className="ah-list">{items.map(entry)}</div></section>:null
   }):<Empty kind="today" title="今天没有到期任务" help="设置截止日期后，到期和逾期事项会出现在这里。"/>:settings}
  </div>
  <nav className="ah-nav" aria-label="主导航">{destinations.map(([id,label,Icon])=><button key={id} aria-current={page===id?'page':undefined} onClick={()=>tab(id)}>
   <span><Icon/>{id==='today'&&due.length>0&&<i/>}</span>{label}
  </button>)}</nav>
 </div>
}

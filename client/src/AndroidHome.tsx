import {useState,useLayoutEffect,useMemo,useRef,type ReactNode,type CSSProperties,type MouseEvent,type TouchEvent} from 'react'
import {ArrowDownWideNarrow,CalendarDays,ChevronDown,ChevronUp,ChevronLeft,ChevronRight,Clock3,Ellipsis,Folder,GripVertical,Info,Layers,ListTodo,Monitor,Plus,Settings,Sparkles,Trash2,UserRound} from 'lucide-react'
import {groups,isTodoBox,TODO_ID,statusOf,deadline,type Action,type Item,type Parent} from './model.ts'
import {useAgenda} from './useAgenda.ts'
import {leafProgress,outlineRows,todoItems,expandPath,type ListEntry,type TaskTree,type AndroidPage} from './androidLists.ts'
import {dragCard} from './drag.ts'
import {Badge,colors} from './components.tsx'
import type {useWorkspace} from './workspace.ts'
import {AccountAvatar,AndroidProfilePage,type AndroidProfile} from './AndroidProfile.tsx'
import './android.css'

type HomeProps={
 account:AndroidProfile
 w:ReturnType<typeof useWorkspace>;t:TaskTree;selected:Parent;group:number;page:AndroidPage
 todoTab:number;setTodoTab:(tab:number)=>void
 profileOpen:boolean;setProfileOpen:(open:boolean)=>void;onLogout:()=>void
 switchPage:(page:AndroidPage)=>void;open:(kind:string,id?:Parent)=>void
 jump:(id:Parent)=>void;add:(id:Parent)=>void;menu:(e:MouseEvent,n:Item)=>void
 circle:(n:Item)=>ReactNode;action:(a:Action)=>Promise<void>;sorting:boolean;sort:(s:boolean)=>void
 flash:string;locate:(n:Item)=>void;notice:ReactNode;connected:boolean;canLogin:boolean
}
const destinations=[
 ['todo','Todo',ListTodo],['projects','项目',Folder],['today','今天',CalendarDays],['mine','我的',UserRound]
] as const
const reduceMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches
export const projectColor=(count:number)=>[0,4,2,1,3,5,6,7,8,9][count%10]
function Empty({title,help,kind}:{title:string;help:string;kind:'todo'|'list'|'today'}){
 return <div className="ah-empty">
  {kind==='todo'?<ListTodo/>:kind==='list'?<Folder/>:<CalendarDays/>}
  <strong>{title}</strong><p>{help}</p>
 </div>
}
function Progress({done,count}:{done:number;count:number}){
 return <span className="ah-progress" aria-label={'已完成 '+done+' 项，共 '+count+' 项'}>
   <span>{done} / {count}</span>
   <span className="ah-meter"><span style={{width:(count?100*done/count:0)+'%'}}/></span>
 </span>
}

export function AndroidHome(props:HomeProps){
 const {w,t,selected,group,page,todoTab,setTodoTab,profileOpen,setProfileOpen,onLogout,switchPage,open,jump,add,menu,circle,action,sorting,sort,flash,locate}=props
 const [folded,fold]=useState<Set<string>>(()=>new Set())
 const {now,due,sections}=useAgenda(t)
 const scroll=useRef<HTMLDivElement>(null),lastScroll=useRef(new Map<string,number>())
 const swipeStart=useRef<{x:number;y:number;blocked:boolean;locked:'none'|'h'|'v';t:number}|null>(null)
 const focus=selected&&selected!==TODO_ID?t.index.get(selected):undefined
 const scope=page==='projects'?(selected||'group'+group):page==='todo'?'todo'+todoTab:page
 const showingProfile=profileOpen&&page==='mine'&&props.connected&&!!props.account
 const sceneKey=showingProfile?'profile':page==='projects'?(selected||'projects'):page
 const path=focus?t.path(focus.id):[]
 const scene=useRef<HTMLDivElement>(null),listPane=useRef<HTMLDivElement>(null)
 const index=destinations.findIndex(([key])=>page===key)
 const previous=useRef({index,depth:path.length,group,todoTab,sceneKey,scope})
 useLayoutEffect(()=>{
  const from=previous.current
  const depth=path.length
  previous.current={index,depth,group,todoTab,sceneKey,scope}
  if(reduceMotion())return
  if(sceneKey!==from.sceneKey){
   if(!scene.current?.animate)return
   const push=sceneKey==='profile'||from.sceneKey==='profile'||(index===from.index&&depth!==from.depth)
   const dir=sceneKey==='profile'?1:from.sceneKey==='profile'?-1:Math.sign(index-from.index||depth-from.depth)
   const animation=scene.current.animate([
    {opacity:.42,transform:'translate3d('+dir*(push?56:28)+'px,0,0) scale('+(push?'.985':'1')+')'},
    {opacity:1,transform:'translate3d(0,0,0) scale(1)'}
   ],{duration:push?320:260,easing:'cubic-bezier(.16,1,.3,1)'})
   return()=>animation.cancel()
  }
  const tabChanged=page==='projects'&&!selected&&group!==from.group?Math.sign(group-from.group)
    :page==='todo'&&todoTab!==from.todoTab?Math.sign(todoTab-from.todoTab):0
  if(tabChanged&&listPane.current?.animate){
   const animation=listPane.current.animate([
    {opacity:.38,transform:'translate3d('+tabChanged*22+'px,0,0)'},
    {opacity:1,transform:'translate3d(0,0,0)'}
   ],{duration:260,easing:'cubic-bezier(.16,1,.3,1)'})
   return()=>animation.cancel()
  }
 },[sceneKey,scope,index,path.length,group,todoTab,page,selected])
 const rows=useMemo(()=>outlineRows(t,focus?focus.id:null,group,w.prefs.hideDone,folded),[t,focus,group,w.prefs.hideDone,folded])
 const todoOpen=useMemo(()=>todoItems(t,false),[t])
 const todoDone=useMemo(()=>todoItems(t,true),[t])
 const activeTodos=todoTab===0?todoOpen:todoDone

 const kids=t.children(focus?focus.id:null).filter(n=>!!focus||!isTodoBox(n))
 const progress=useMemo(()=>{
   const projects=focus?[focus.id]:t.children(null).filter(n=>!isTodoBox(n)).map(n=>n.id)
   return new Map(projects.map(id=>[id,leafProgress(t,id)]))
 },[t,focus])
 const descendants=useMemo(()=>focus?t.below(focus.id):[],[t,focus])
 const branches=useMemo(()=>descendants.filter(n=>t.children(n.id).length),[t,descendants])
 const anyOpen=branches.some(n=>!folded.has(n.id))
 useLayoutEffect(()=>{
  const list=scroll.current
  if(!list||showingProfile)return
  list.scrollTop=lastScroll.current.get(scope)||0
  const save=()=>lastScroll.current.set(scope,list.scrollTop)
  list.addEventListener('scroll',save)
  return()=>list.removeEventListener('scroll',save)
 },[scope,showingProfile])
 useLayoutEffect(()=>{
  if(!flash||!t.active(flash))return
  if(page==='projects')fold(prev=>expandPath(t,flash,prev))
  if(page==='projects'||page==='todo'){
   const id=requestAnimationFrame(()=>{
    const target=scroll.current?.querySelector<HTMLElement>('[data-item="'+flash+'"]')
    target?.scrollIntoView({block:'nearest'})
   })
   return()=>cancelAnimationFrame(id)
  }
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
  setProfileOpen(false)
  if(key===page&&key==='projects'&&focus)jump(null)
  else if(key===page)scroll.current?.scrollTo({top:0,behavior:reduceMotion()?'auto':'smooth'})
  else switchPage(key)
 }
 function onTouchStart(e:TouchEvent<HTMLDivElement>){
  if(e.touches.length!==1||sorting){swipeStart.current=null;return}
  const target=e.target as HTMLElement|null
  const blocked=!!target?.closest('input,textarea,select,.sortHandle,.ah-trail,.ah-cropper,.ah-preset-grid')
  const touch=e.touches[0]
  swipeStart.current={x:touch.clientX,y:touch.clientY,blocked,locked:'none',t:Date.now()}
 }
 function onTouchMove(e:TouchEvent<HTMLDivElement>){
  const start=swipeStart.current
  if(!start||start.blocked||sorting||document.body.classList.contains('dragging')){
   if(scene.current?.style.transform){scene.current.style.transition='';scene.current.style.transform='';scene.current.style.opacity=''}
   return
  }
  const touch=e.touches[0]
  if(!touch||!scene.current)return
  const dx=touch.clientX-start.x,dy=touch.clientY-start.y
  if(start.locked==='none'){
   if(Math.abs(dx)<10&&Math.abs(dy)<10)return
   start.locked=Math.abs(dx)>Math.abs(dy)*1.25?'h':'v'
  }
  if(start.locked!=='h')return
  const atLeft=showingProfile||(page==='projects'&&!!focus)?false:index<=0
  const atRight=showingProfile||(page==='projects'&&!!focus)?true:index>=destinations.length-1
  const resist=(dx>0&&atLeft)||(dx<0&&atRight)?0.18:0.46
  const shift=Math.max(-135,Math.min(135,dx*resist))
  scene.current.style.transition='none'
  scene.current.style.transform='translate3d('+shift.toFixed(1)+'px,0,0)'
  scene.current.style.opacity=String(Math.max(0.72,1-Math.abs(shift)/420))
 }
 function onTouchEnd(e:TouchEvent<HTMLDivElement>){
  const start=swipeStart.current
  swipeStart.current=null
  const el=scene.current
  const reset=()=>{
   if(!el)return
   el.style.transition='transform .28s cubic-bezier(.22,1.12,.36,1), opacity .22s ease'
   el.style.transform='translate3d(0,0,0)'
   el.style.opacity='1'
   window.setTimeout(()=>{if(el.style.transform==='translate3d(0px, 0px, 0px)'||el.style.transform==='translate3d(0,0,0)'){el.style.transition='';el.style.transform='';el.style.opacity=''}},290)
  }
  if(!start||start.blocked||sorting||start.locked==='v'||document.body.classList.contains('dragging')){reset();return}
  const touch=e.changedTouches[0]
  if(!touch){reset();return}
  const dx=touch.clientX-start.x,dy=touch.clientY-start.y
  const elapsed=Math.max(1,Date.now()-start.t)
  const fast=Math.abs(dx)>34&&Math.abs(dx)/elapsed>0.42&&Math.abs(dx)>Math.abs(dy)*1.3
  const far=Math.abs(dx)>=58&&Math.abs(dx)>=Math.abs(dy)*1.35
  if(!fast&&!far){reset();return}
  if(showingProfile){
   if(dx>0){if(el){el.style.transition='';el.style.transform='';el.style.opacity=''}setProfileOpen(false);return}
   reset();return
  }
  if(page==='projects'&&focus){
   if(dx>0){if(el){el.style.transition='';el.style.transform='';el.style.opacity=''}jump(focus.parent);return}
   reset();return
  }
  const nextIndex=index+(dx<0?1:-1)
  if(nextIndex>=0&&nextIndex<destinations.length){
   if(el){el.style.transition='';el.style.transform='';el.style.opacity=''}
   switchPage(destinations[nextIndex][0])
   return
  }
  reset()
 }
 const more=(n:Item)=><button className="ah-icon" aria-label={'更多 · '+n.title} onClick={e=>menu(e,n)}><Ellipsis/></button>
 const badge=(n:Item)=><Badge item={n} img={w.local.images[n.id]}/>
 function timestamp(n:Item){
  if(!n.deadline||n.done)return null
  const d=deadline(n.deadline,now)
  return <span className={'ah-time'+(d.late?' overdue':'')}><Clock3/>{d.label}</span>
 }
 function row({item:n,depth,count,completed:done,open:expanded}:ListEntry,position:number){
  const root=!n.parent, hasKids=count>0,canExpand=hasKids&&(!w.prefs.hideDone||count>done)
  const select=()=>root?jump(n.id):canExpand?toggleFold(n.id):open('edit',n.id)
  return <div key={n.id} className={'row ah-row'+(root?' ah-project':'')+(n.done?' ah-done':'')+(flash===n.id?' flash':'')}
    data-item={n.id} data-parent={n.parent||'root'} data-group={statusOf(n)}
    style={{'--depth':Math.min(depth,4),'--item-color':colors[n.color]} as CSSProperties}>
    {depth>0&&<span className={'ah-indent'+(rows[position+1]?.depth===depth?' continued':'')} aria-hidden="true"/>}
    {circle(n)}
    <button className="ah-task" onPointerDown={e=>{if(!sorting)dragCard(e,n.id,action)}} onContextMenu={e=>e.preventDefault()}
      onClick={select} aria-label={root?'打开项目 '+n.title:canExpand?(expanded?'收起 ':'展开 ')+n.title:'编辑 '+n.title} aria-expanded={!root&&canExpand?expanded:undefined}>
     {(root||n.symbol||n.character||w.local.images[n.id])&&badge(n)}
     <span className="ah-copy">
      <span className="ah-name">{n.title}{!root&&canExpand&&(expanded?<ChevronDown/>:<ChevronRight/>)}</span>
      {root&&hasKids&&<Progress {...progress.get(n.id)!}/>}
      {timestamp(n)}
     </span>
    </button>
    {sorting?<button className="ah-icon sortHandle" aria-label={'拖动排序 '+n.title} onPointerDown={e=>dragCard(e,n.id,action)} onClick={e=>menu(e,n)}><GripVertical/></button>:<>
     {!root&&depth===0&&depth+path.length+1<10&&<button className="ah-icon ah-child" aria-label={'给 '+n.title+' 添加子项'} onClick={()=>add(n.id)}><Plus/></button>}
     {more(n)}</>}
    {n.note&&!sorting&&<button className="ah-note" onClick={()=>open('note',n.id)}>{n.note}</button>}
  </div>
 }
 function todoRow(n:Item){
  return <div key={n.id} className={'row ah-row ah-todo-row'+(n.done?' ah-done':'')+(flash===n.id?' flash':'')}
    data-item={n.id} data-parent={TODO_ID} data-group={statusOf(n)}>
    {circle(n)}
    <button className="ah-task" onPointerDown={e=>{if(!sorting)dragCard(e,n.id,action)}} onContextMenu={e=>e.preventDefault()}
      onClick={()=>open('edit',n.id)} aria-label={'编辑 '+n.title}>
     <span className="ah-copy">
      <span className="ah-name">{n.title}</span>
      {timestamp(n)}
     </span>
    </button>
    {sorting?<button className="ah-icon sortHandle" aria-label={'拖动排序 '+n.title} onPointerDown={e=>dragCard(e,n.id,action)} onClick={e=>menu(e,n)}><GripVertical/></button>:more(n)}
    {n.note&&!sorting&&<button className="ah-note" onClick={()=>open('note',n.id)}>{n.note}</button>}
  </div>
 }
 const listCount=page==='todo'?activeTodos.length:rows.length
 const sortButton=(listCount>1||sorting)&&<button className="ah-icon ah-sort" aria-label={sorting?'完成排序':'排序'} aria-pressed={sorting} onClick={()=>sort(!sorting)}>{sorting?'完成':<ArrowDownWideNarrow/>}</button>
 const newButton=page==='todo'
   ?<button className="ah-new" aria-label="添加 Todo" onClick={()=>add(TODO_ID)}><Plus/></button>
   :path.length<10&&<button className="ah-new" aria-label={focus?'添加子项':'新建项目'} onClick={()=>add(focus?focus.id:null)}><Plus/></button>
 const todoHeader=<>
  <div className="ah-head"><h1>Todo</h1>{sortButton}{newButton}</div>
  <div className="ah-tabs ah-seg" style={{'--seg':todoTab,'--seg-n':2} as CSSProperties}>
   <button aria-pressed={todoTab===0} onClick={()=>{sort(false);setTodoTab(0)}}>进行中{todoOpen.length>0?' '+todoOpen.length:''}</button>
   <button aria-pressed={todoTab===1} onClick={()=>{sort(false);setTodoTab(1)}}>已完成{todoDone.length>0?' '+todoDone.length:''}</button>
  </div>
 </>
 const projects=<>
  {focus?<div className="ah-head ah-detail">
   <button className="ah-icon" aria-label="返回上一级" onClick={()=>jump(focus.parent)}><ChevronLeft/></button>
   <button className="ah-project-name" onClick={()=>open('edit',focus.id)}>{focus.title}</button>
   {more(focus)}{newButton}
  </div>:<div className="ah-head"><h1>项目</h1>{sortButton}{newButton}</div>}
  {focus?<div className="ah-tools" style={{'--item-color':colors[focus.color]} as CSSProperties}>
   {circle(focus)}<Progress {...progress.get(focus.id)!}/>
   {!!branches.length&&<button className="ah-fold" onClick={allBranches}>{anyOpen?'折叠全部':'展开全部'}{anyOpen?<ChevronUp/>:<ChevronDown/>}</button>}
   {sortButton}
  </div>:<div className="ah-tabs ah-seg" style={{'--seg':group,'--seg-n':groups.length} as CSSProperties}>
   {groups.map((g,i)=><button key={g} aria-pressed={i===group} onClick={()=>{sort(false);w.update({tab:i,selected:null})}}>{g}</button>)}
  </div>}
 </>
 function entry(n:Item){
  const route=t.path(n.id).slice(0,-1).map(x=>x.title).join(' › ')
  return <div className="ah-result" key={n.id}>
   {circle(n)}
   <button className="ah-task" onClick={()=>locate(n)}>
    <span className="ah-copy"><span className="ah-name">{n.title}</span>
    <small>{route||'项目'}</small>{timestamp(n)}</span>
    <ChevronRight className="ah-enter"/>
   </button>{more(n)}
  </div>
 }
 const isTodo=page==='todo'
 const isToday=page==='today'
 const isMine=page==='mine'
 const hasProjects=t.children(null).some(n=>!isTodoBox(n))
 const syncLabel=w.error?'连接异常':w.draft?'有修改待同步':w.busy?'正在同步':'已开启自动同步'
 const settingsRow=(kind:string,label:string,icon:ReactNode,extra='')=><button className="ah-setting" onClick={()=>open(kind)}>{icon}<span>{label}{extra&&<small>{extra}</small>}</span><ChevronRight/></button>
 const mineContent=<>
  {props.connected
    ?<button className="ah-list ah-me-card" onClick={()=>setProfileOpen(true)}>
      {props.account?<AccountAvatar account={props.account}/>:<span className="ah-avatar"><UserRound/></span>}
      <span className="ah-me-copy">
       <strong dir="auto">{props.account?.displayName||props.account?.hint||'我的账号'}</strong>
       <small>{(props.account?.customName.trim()||props.account?.name.trim())&&props.account?.hint?props.account.hint+' · ':''}{syncLabel}</small>
      </span>
      <ChevronRight/>
    </button>
    :props.canLogin&&<button className="ah-list ah-me-card" onClick={()=>open('account')}>
      <span className="ah-avatar"><UserRound/></span>
      <span className="ah-me-copy">
       <strong>登录或注册</strong>
       <small>邮箱注册或登录，四端同步 Todo 与项目</small>
      </span>
      <ChevronRight/>
    </button>}
  <section className="ah-list ah-settings">
    {settingsRow('settings','外观与显示',<Monitor/>)}
    {settingsRow('ai','AI 清单导入',<Sparkles/>)}
    {settingsRow('trash','已删除',<Trash2/>)}
    {settingsRow('versions','版本与更新',<Info/>)}
  </section>
 </>
 return <div className="ah-shell">
  <div ref={scene} className="ah-scene" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={onTouchEnd}>
   {showingProfile&&props.account
     ?<AndroidProfilePage account={props.account} syncLabel={syncLabel} busy={w.busy||!!w.draft}
       onBack={()=>setProfileOpen(false)} onLogout={onLogout} warn={w.warn} tell={w.tell}/>
     :<>
      {isTodo?todoHeader:page==='projects'?projects:<div className="ah-head"><h1>{isToday?'今天':'我的'}</h1>
       {isToday&&<span className="ah-date">{now.getMonth()+1}月{now.getDate()}日　周{'日一二三四五六'[now.getDay()]}</span>}
      </div>}
      {props.notice}
      <div className="ah-scroll" ref={scroll} data-android-list="" data-parent={isTodo?TODO_ID:focus?focus.id:'root'}>
       <div ref={listPane} className="ah-list-pane">
       {isTodo?activeTodos.length>0?<div className="ah-list">{activeTodos.map(todoRow)}</div>:
         <Empty kind="todo" title={todoTab===0?'今天有什么小事？':'还没有已完成的 Todo'}
          help={todoTab===0?'点右上角 ＋ 随手记下待办；长按可拖动排序。':'勾选完成的 Todo 会收纳在这里，随时可以重新打开。'}/>:
       page==='projects'?<>
        {path.length>1&&<div className="ah-trail">{path.slice(0,-1).map(n=><button key={n.id} onClick={()=>jump(n.id)}><Layers/>{n.title}<ChevronRight/></button>)}</div>}
        {focus&&(focus.note||focus.deadline)&&<button className="ah-description" onClick={()=>open('note',focus.id)}>{focus.note}{timestamp(focus)}</button>}
        {rows.length>0?<div className="ah-list">{rows.map(row)}</div>:
         <Empty kind="list" title={focus?(kids.length?'已隐藏完成项':path.length===10?'已到第十层':'还没有子项'):group?'暂无'+groups[group]+'的项目':hasProjects?'没有进行中的项目':'开始第一个项目'}
          help={focus?(kids.length?'可以在「我的 → 外观与显示」里取消隐藏。':path.length===10?'点上方标题，编辑这项任务。':'点右上角 ＋ 拆分任务。'):group?'在「进行中」管理其他项目。':hasProjects?'可以切换到其他分组，或在右上角新建项目。':'点右上角 ＋，写下你想推进的项目。'}/>}
       </>:
       isToday?due.length?sections.map(({items,label})=>{
        return items.length?<section key={label}><h2>{label} · {items.length}</h2><div className="ah-list">{items.map(entry)}</div></section>:null
       }):<Empty kind="today" title="今天没有到期任务" help="给 Todo 或项目设置截止日期后，到期和逾期事项会出现在这里。"/>:isMine?mineContent:null}
       </div>
      </div>
     </>}
  </div>
  <nav className="ah-nav" style={{'--tab':index} as CSSProperties} aria-label="主导航">{destinations.map(([id,label,Icon])=><button key={id} aria-current={page===id?'page':undefined} onClick={()=>tab(id)}>
   <span><Icon/></span>{label}
  </button>)}</nav>
 </div>
}

// The wave edges are part of the theme. They scale to the full window behind both system bars.
export function AndroidWaves(){
 return <svg className="ah-waves" viewBox="0 0 400 360" preserveAspectRatio="none" aria-hidden="true">
  <defs>
    <linearGradient id="veil" x1="0" y1="0" x2="0.26" y2="1">
     <stop stopColor="currentColor" stopOpacity=".24"/><stop offset=".42" stopColor="currentColor" stopOpacity=".04"/><stop offset=".77" stopColor="white" stopOpacity=".42"/><stop offset="1" stopColor="white" stopOpacity="0"/>
    </linearGradient>
    <linearGradient id="silk" x1="0" y1="0" x2=".27" y2=".7">
     <stop stopColor="white" stopOpacity=".02"/><stop offset=".42" stopColor="currentColor" stopOpacity=".32"/><stop offset=".8" stopColor="white" stopOpacity=".23"/><stop offset="1" stopColor="currentColor" stopOpacity=".05"/>
    </linearGradient>
    <linearGradient id="crest" x1=".2" y1="0" x2=".45" y2="1">
     <stop stopColor="white" stopOpacity=".4"/><stop offset=".15" stopColor="currentColor" stopOpacity=".31"/><stop offset=".65" stopColor="white" stopOpacity=".3"/><stop offset="1" stopColor="white" stopOpacity="0"/>
    </linearGradient>
  </defs>
  <path style={{fill:'url(#veil)'}} d="M-5 128 C139 99 161 239 405 80 V365 H-5Z"/>
  <path style={{fill:'url(#silk)'}} d="M-5 151 C207 246 216 68 405 29 V365 H-5Z"/>
  <path style={{fill:'url(#silk)'}} d="M-5 265 C151 276 247 108 405 97 V365 H-5Z"/>
  <path style={{fill:'url(#crest)'}} d="M-5 236 C144 216 259 116 405 161 V365 H-5Z"/>
 </svg>
}

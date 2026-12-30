import './compat/webview.ts'
import {usePhoneViewport} from './phone.ts'
import {useUpdates,version} from './useUpdates.tsx'
import {DeviceLogin,Review} from './DeviceLogin.tsx'
import {CloudPanel} from './CloudPanel.tsx'
import {SignIn,Profile} from './AccountPanel.tsx'
import {CircleUserRound,GripVertical} from 'lucide-react'
import React,{useState,useEffect,useMemo,useRef,useLayoutEffect,type CSSProperties} from 'react'
import {createRoot} from 'react-dom/client'
import {ChevronLeft,ChevronRight,ChevronDown,MoreHorizontal,X,LayoutGrid,ListTodo,Trash2,Pin,Plus,Search,Sparkles,PanelsTopLeft,Settings2,Check,CalendarDays,SquarePen,Pause,Play,ArrowUp,ArrowDown,FolderInput,Database,Cloud,MonitorSmartphone,Undo2,Redo2,FileUp,Download,ImagePlus,RefreshCw,Copy,Smartphone,Monitor,ChevronsRight,Clock,PanelTopClose,Eye,EyeOff} from 'lucide-react'
import {invoke} from '@tauri-apps/api/core'
import {tree,make,today,TODO_ID,isTodoBox,groups,statusOf,deadline,type Parent,type Item,type Action} from './model.ts'
import {fromMac,type Migration} from './compat/workspace.ts'
import {decodeAppearance} from './appearance.ts'
import {useWorkspace} from './workspace.ts'
import {Badge,Editor,Dialog,Move,AI,Files} from './components.tsx'
import {dragCard,track} from './drag.ts'
import * as io from './io.ts'
import './style.css'
import {Today} from './Today.tsx'
import {useAgenda} from './useAgenda.ts'
import {useAndroidProfile} from './AndroidProfile.tsx'
import {AndroidHome,AndroidWaves,projectColor} from './AndroidHome.tsx'
import {todoItems,type AndroidPage} from './androidLists.ts'
const {native,pin,preview,system,mac,isDesktop,panel}=io
type Modal={kind:string,id?:Parent,x?:number,y?:number,original?:Item}
const names=['晴空','青岚','晚霞','鸢尾','素净']
const platforms=[['mac','Mac'],['windows','Windows'],['ios','iPhone'],['android','Android']]
const idOf=(id:Parent)=>id||'root'
function App(){
 const updates=useUpdates()
 const w=useWorkspace(),{snap,prefs:p,local,update,tell,warn}=w
 const [modal,m]=useState<Modal|null>(null),[width,size]=useState(innerWidth)
 useEffect(()=>{if(!w.draft&&(modal?.kind==='draft'||modal?.kind==='discard'))m(null)},[w.draft,modal?.kind])
 const [future,ahead]=useState<Parent[]>([]),[adding,add]=useState<Parent|undefined>(),[name,rename]=useState(''),[quickDue,setQuickDue]=useState<string|null>(null)
 const [composeClosing,setComposeClosing]=useState(false)
 const composeTimer=useRef(0)
 const dismissCompose=()=>{
   if(!android){add(undefined);rename('');setQuickDue(null);return}
   if(composeTimer.current)return
   const activeEl=document.activeElement as HTMLElement|null
   if(activeEl?.closest('.ah-compose'))activeEl.blur()
   setComposeClosing(true)
   composeTimer.current=window.setTimeout(()=>{
     composeTimer.current=0
     setComposeClosing(false)
     add(undefined);rename('');setQuickDue(null)
   },175)
 }
 const [search,query]=useState(''),[closed,fold]=useState<string[]>([]),[stage,prepare]=useState<Migration|null>(null)
 const [layout,restoreLayout]=useState(false)
 const [seed,seedSource]=useState<io.Snap|null>(null)
 const [url,address]=useState('http://127.0.0.1:17832/v1/sync'),[token,secret]=useState(''),[agent,allow]=useState(false)
 const [format,choose]=useState('JSON'),[registration,askRegister]=useState(''),[connecting,locking]=useState(false)
 const [expanded,expand]=useState<string[]>([]),[flash,light]=useState(''),[config,code]=useState('')
 const container=useRef<HTMLDivElement>(null),bar=useRef<HTMLDivElement>(null),quick=useRef<HTMLDivElement>(null)
 const t=useMemo(()=>tree(snap.items),[snap])
 const selected=pin?(pin==='root'?null:pin):(t.active(p.selected)&&p.selected!==TODO_ID?p.selected:null)
 const selectedPath=t.active(selected)?t.path(selected):[]
 const path=[null,...selectedPath.map(n=>n.id)]
 const group=selectedPath[0]?groups.indexOf(statusOf(selectedPath[0])):p.tab
 const mobile=io.isPhone||width<580
 const android=!pin&&mobile&&(!!io.androidApp||system==='android')
 const [page,switchPage]=useState<AndroidPage>('todo')
 const [todoTab,setTodoTab]=useState(0)
 const [profileOpen,setProfileOpen]=useState(false)
 const [todoOpenMobile,showTodoView]=useState(false)
 const [agendaOpen,showToday]=useState(false)
 const todoView=todoOpenMobile&&mobile&&!android&&!pin&&!agendaOpen
 const todayView=agendaOpen&&!pin&&!android
 const agenda=useAgenda(t,!pin&&!android)
 const [sorting,sort]=useState(false)
 usePhoneViewport(mobile&&!pin)
 useLayoutEffect(()=>{
   if(android)io.androidApp?.appearance?.(p.dark,p.theme)
 },[android,p.dark,p.theme])
 const visible=mobile||pin?1:Math.min(p.limit,Math.max(1,Math.floor((width-10)/192)))
 const columns=pin?[selected]:path
 const item=modal?.id?t.index.get(modal.id):undefined
 const target=modal?.id??null
 const showProgressOf=(id:string)=>!p.hideProgress?.[id]
 const setProgressVisible=(id:string,show:boolean)=>{
   const next={...(p.hideProgress||{})}
   if(show)delete next[id]
   else next[id]=true
   update({hideProgress:next})
 }
 const close=()=>{m(null);prepare(null);seedSource(null);secret('');askRegister('')}
 const open=(kind:string,id?:Parent)=>{
   if(android&&(kind==='profile'||kind==='sync')&&io.usingCloud()){setProfileOpen(true);switchPage('mine');m(null);return}
   if(kind==='new'&&adding===undefined)rename('')
   m({kind,id,original:id?t.index.get(id):undefined})
 }
 const edit=(id:Parent,note=false)=>open(note?'note':'edit',id)
 const jump=(id:Parent,history=true)=>{
   sort(false)
   if(pin){panel('show',idOf(id));return}
   if(id===TODO_ID){
     showToday(false)
     if(android)switchPage('todo')
     else if(mobile)showTodoView(true)
     close()
     requestAnimationFrame(()=>container.current?.scrollTo({left:0,behavior:'smooth'}))
     return
   }
   if(!t.active(id))return
   showToday(false);showTodoView(false)
   if(android)switchPage('projects')
   if(history)ahead([])
   update({selected:id,tab:id?groups.indexOf(statusOf(t.path(id)[0])):group});close()
   requestAnimationFrame(()=>container.current?.scrollTo({left:container.current.scrollWidth,behavior:'smooth'}))
 }
 const locateToday=(n:Item)=>{
   if(!t.active(n.id))return
   stopQuick();sort(false);ahead([]);showToday(false)
   if(n.parent===TODO_ID){
     setTodoTab(n.done?1:0)
     if(android)switchPage('todo')
     else if(mobile)showTodoView(true)
     light(n.id)
     requestAnimationFrame(()=>{
       const row=container.current?.querySelector<HTMLElement>('[data-item="'+n.id+'"]')
       row?.scrollIntoView({block:'center',inline:'nearest'})
       row?.querySelector<HTMLButtonElement>('.headline')?.focus({preventScroll:true})
     })
     return
   }
   showTodoView(false)
   update({selected:n.parent,tab:groups.indexOf(statusOf(t.path(n.id)[0]))})
   light(n.id)
   requestAnimationFrame(()=>{
     const row=container.current?.querySelector<HTMLElement>('[data-item="'+n.id+'"]')
     row?.scrollIntoView({block:'center',inline:'nearest'})
     row?.querySelector<HTMLButtonElement>('.headline')?.focus({preventScroll:true})
   })
 }
 const locate=(n:Item)=>{
   if(n.parent===TODO_ID){
     setTodoTab(n.done?1:0)
     if(android)switchPage('todo')
     else if(mobile)showTodoView(true)
     light(n.id)
     return
   }
   const path=t.path(n.id)
   // Results that would be hidden by the display filter can still be inspected.
   if(wantsHidden(path)){open('edit',n.id);return}
   jump(path[0].id)
   if(n.parent)light(n.id)
 }
 function wantsHidden(path:Item[]){return p.hideDone&&path.slice(1).some(n=>n.done)}
 const back=()=>{if(todayView){showToday(false);return}if(todoView){showTodoView(false);return}if(selected){ahead([selected,...future]);jump(t.index.get(selected)?.parent??null,false)}}
 const forward=()=>{if(future.length){jump(future[0],false);ahead(future.slice(1))}}
 const pinIt=(id:Parent)=>w.togglePin(idOf(id),id?t.index.get(id)!.title:'我的项目')
 const top=()=>{panel('top',String(!p.top)).catch(warn);update({top:!p.top})}
 const quickAdd=(id:Parent)=>{
   if(composeTimer.current){clearTimeout(composeTimer.current);composeTimer.current=0;setComposeClosing(false)}
   showToday(false)
   setQuickDue(null)
   if(id===TODO_ID){
     setTodoTab(0)
     if(android)switchPage('todo')
     else if(mobile)showTodoView(true)
     sort(false);add(TODO_ID);rename('')
     return
   }
   if(t.path(id).length>=10)return tell('最多支持十层')
   showTodoView(false)
   if(android)switchPage('projects')
   if(!id&&(group!==0||selected))update({selected:null,tab:0})
   sort(false);add(id);rename('')
 }
 const stopQuick=()=>{dismissCompose()}
 const submitQuick=async()=>{
   if(adding===undefined||composeTimer.current)return
   const label=name.trim(),parent=adding,due=quickDue
   const projectCount=t.children(null).filter(n=>!isTodoBox(n)).length
   if(android){
     if(w.busy)return
     if(!label){dismissCompose();return}
     const created=make(label,parent,{color:parent?0:projectColor(projectCount),deadline:due})
     dismissCompose()
     if(parent===TODO_ID){setTodoTab(0);switchPage('todo')}
     else if(parent&&(!selected||!t.path(parent).some(n=>n.id===selected)))jump(t.path(parent)[0].id)
     light(created.id)
     void w.apply({kind:'create',rows:[created]})
     return
   }
   if(mobile){
     if(w.busy)return
     if(!label)return stopQuick()
     const created=make(label,parent,{color:parent?0:projectCount%10,deadline:null})
     if(await w.apply({kind:'create',rows:[created]})){
       stopQuick()
       if(parent===TODO_ID)setTodoTab(0)
       light(created.id)
       requestAnimationFrame(()=>container.current?.querySelector('[data-item="'+created.id+'"]')?.scrollIntoView({block:'nearest'}))
     }
     return
   }
   stopQuick()
   if(label)await w.apply({kind:'create',rows:[make(label,parent,{color:parent?0:projectCount%10})]})
 }
 useEffect(()=>{
   if(adding===undefined||mobile)return
   quick.current?.scrollIntoView({block:'nearest'})
   const blur=(e:PointerEvent)=>{if(!quick.current?.contains(e.target as Node))submitQuick()}
   document.addEventListener('pointerdown',blur,true)
   return()=>document.removeEventListener('pointerdown',blur,true)
 },[adding,name,mobile])
 useLayoutEffect(()=>{if(container.current)container.current.scrollLeft=container.current.scrollWidth;if(bar.current)bar.current.scrollLeft=bar.current.scrollWidth},[selected,width,visible,w.ready,todayView])
 useEffect(()=>{
  const resize=()=>size(innerWidth)
  window.addEventListener('resize',resize)
  io.load('agent-enabled',false).then(allow)
  if(native)invoke<{db:string,node:string,script:string}>('info').then(v=>{
    code(JSON.stringify({mcpServers:{'todoflow-next':{command:v.node,args:[v.script,'--db',v.db]}}},null,2))
  })
  return()=>window.removeEventListener('resize',resize)
 },[])
 useEffect(()=>{
   const navigate=(id:string)=>jump(id==='root'?null:id)
   const event=io.on('navigate',navigate)
   const web=(e:MessageEvent)=>{if(!io.offline&&e.origin===location.origin&&e.data?.navigate)navigate(e.data.navigate)}
   window.addEventListener('message',web)
   return()=>{event.then(fn=>fn());window.removeEventListener('message',web)}
 },[snap])
 useEffect(()=>{
   if(!flash)return
   const timer=setTimeout(()=>light(''),1150)
   return()=>clearTimeout(timer)
 },[flash])
 useEffect(()=>{
  if(!io.androidApp)return
  const leave=(e:Event)=>{
    if(modal)close()
    else if(adding!==undefined)stopQuick()
    else if(sorting)sort(false)
    else if(android&&profileOpen)setProfileOpen(false)
    else if(android&&page==='projects'&&selected)jump(t.index.get(selected)?.parent??null)
    else if(android&&page!=='todo')switchPage('todo')
    else if(selected)back()
    else return
    e.preventDefault()
  }
  window.addEventListener('todoflow-back',leave)
  return()=>window.removeEventListener('todoflow-back',leave)
 })
 useEffect(()=>{
  const key=(e:KeyboardEvent)=>{
    if(e.key==='Escape'){if(modal)close();else if(todayView)showToday(false);else stopQuick();return}
    if(e.isComposing||modal||!(e.metaKey||e.ctrlKey)||/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName))return
    switch(e.key.toLowerCase()){
      case 'n':if(e.shiftKey&&!pin)jump(null);quickAdd(e.shiftKey&&!pin?null:selected);break
      case 'i':open('ai');break
      case 'f':if(!android){query('');open('search')}break
      case 'z':w.history(e.shiftKey);break
      case 'y':w.history(true);break
      case '[':back();break
      case ']':forward();break
      case '0':panel('show');break
      case 't':if(!e.shiftKey)return;top();break
      case 'd':if(!e.shiftKey)return;update({hideDone:!p.hideDone});break
      case 'p':if(!e.shiftKey||pin)return;pinIt(selected);break
      default:return
    }
    e.preventDefault()
  }
  window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)
 })
 async function action(a:Action){
   if(await w.apply(a)){
     if(a.kind==='toggle'){
       if(!android&&!todayView)light(a.id)
       fold(closed.filter(id=>id!==idOf(t.index.get(a.id)!.parent)))
       if(!todayView&&!t.index.get(a.id)!.parent&&(!android||selected===a.id))update({tab:t.index.get(a.id)!.done?0:1,selected:null})
     }
     if(a.kind==='remove'){
       if(path.includes(a.id))update({selected:t.index.get(a.id)!.parent})
       for(const id of [a.id,...t.below(a.id).map(n=>n.id)])if(w.pins.includes(id))panel('unpin',id)
     }
     if(android&&a.kind==='create'&&a.rows.length){
       const first=a.rows[0]
       if(first.parent===TODO_ID){setTodoTab(0);switchPage('todo')}
       else{
         switchPage('projects')
         update({selected:first.parent?t.path(first.parent)[0].id:null,tab:0})
       }
       light(first.id)
     }
     if(a.kind==='move'){
       if(a.into===TODO_ID)tell('已移入 Todo')
       else if(a.into===null&&t.index.get(a.id)?.parent===TODO_ID)tell('已转为项目')
     }
     if(a.kind==='create'&&a.rows.length>1)tell('已导入 '+a.rows.length+' 项')
     close()
   }
 }
 const toggle=(n:Item)=>!n.done&&t.below(n.id).some(c=>!c.done)?open('complete',n.id):action({kind:'toggle',id:n.id})
 const circle=(n:Item)=><button className={'check'+(n.done?' checked':'')} title={n.done?'重新打开':'标记完成'} aria-label={(n.done?'重新打开 ':'完成 ')+n.title} onClick={()=>toggle(n)}>{n.done&&<Check/>}</button>
 const menu=(e:React.MouseEvent,n:Item)=>{e.preventDefault();m({kind:'menu',id:n.id,x:e.clientX,y:e.clientY})}
 const more=(n:Item)=><button className="icon dots" title={'更多 · '+n.title} onClick={e=>menu(e,n)}><MoreHorizontal/></button>
 function row(n:Item){
  const children=t.children(n.id),count=children.filter(c=>c.done).length
  const current=path.includes(n.id),date=n.deadline&&!n.done?deadline(n.deadline):null
  return <div key={n.id} data-item={n.id} data-group={statusOf(n)} className={'row '+(current?'active ':'')+(n.done?'done ':'')+(flash===n.id?'flash':'')} style={{minHeight:mobile?undefined:p.heights[n.id]||undefined}} onContextMenu={mobile?undefined:e=>menu(e,n)}>
    {circle(n)}
    <div className="grow bodytext">
      <button className="headline" onPointerDown={mobile?undefined:e=>dragCard(e,n.id,action)} onClick={()=>jump(n.id)}>
       {(!n.parent||n.symbol||n.character||local.images[n.id])&&<Badge item={n} img={local.images[n.id]}/>}
       <span className="grow"><span className="title">{n.title}</span>{!n.parent&&children.length>0&&showProgressOf(n.id)&&<small>已完成 {count} / {children.length}</small>}</span>
       {n.parent&&children.length>0&&<span className="bubble">{count}/{children.length}</span>}<ChevronRight className="to" size={15}/>
      </button>
      {date&&<button className={'due '+(date.late?'late':'')} onClick={()=>edit(n.id)}><Clock/>{date.label}</button>}
      {n.note&&<div className="memo"><button className={expanded.includes(n.id)?'full':''} onClick={()=>edit(n.id,true)}>{n.note}</button>{(n.note.length>26||n.note.includes('\n'))&&<button className="smalllink" onClick={()=>expand(expanded.includes(n.id)?expanded.filter(id=>id!==n.id):[...expanded,n.id])}>{expanded.includes(n.id)?'收起':'展开'}</button>}</div>}
    </div>
    {mobile&&sorting?<button className="icon sortHandle" aria-label={'拖动排序 '+n.title} onPointerDown={e=>dragCard(e,n.id,action)} onClick={e=>menu(e,n)}><GripVertical/></button>:more(n)}
    {!mobile&&<div className="height" title="拖动改变高度，双击复原" onDoubleClick={()=>update({heights:{...p.heights,[n.id]:0}})} onPointerDown={e=>{
      const box=e.currentTarget.parentElement!,h=box.offsetHeight;let height=h
      track(e,(_,y)=>{height=Math.min(520,Math.max(36,h+y));box.style.minHeight=height+'px'},()=>update({heights:{...p.heights,[n.id]:height}}))
    }}/>}
  </div>
 }
 function todoRowDesktop(n:Item){
  const date=n.deadline&&!n.done?deadline(n.deadline):null
  return <div key={n.id} data-item={n.id} data-group={statusOf(n)} data-todo-color={n.color>0?n.color:undefined} className={'row todoRow '+(n.done?'done ':'')+(flash===n.id?'flash':'')} onContextMenu={mobile?undefined:e=>menu(e,n)}>
    {circle(n)}
    <div className="grow bodytext">
      <button className="headline" onPointerDown={mobile?undefined:e=>dragCard(e,n.id,action)} onClick={()=>edit(n.id)}>
       <span className="grow"><span className="title">{n.title}</span></span>
      </button>
      {date&&<button className={'due '+(date.late?'late':'')} onClick={()=>edit(n.id)}><Clock/>{date.label}</button>}
      {n.note&&<div className="memo"><button className={expanded.includes(n.id)?'full':''} onClick={()=>edit(n.id,true)}>{n.note}</button>{(n.note.length>26||n.note.includes('\n'))&&<button className="smalllink" onClick={()=>expand(expanded.includes(n.id)?expanded.filter(id=>id!==n.id):[...expanded,n.id])}>{expanded.includes(n.id)?'收起':'展开'}</button>}</div>}
    </div>
    {mobile&&sorting?<button className="icon sortHandle" aria-label={'拖动排序 '+n.title} onPointerDown={e=>dragCard(e,n.id,action)} onClick={e=>menu(e,n)}><GripVertical/></button>:more(n)}
  </div>
 }
 function todoColumn(){
  const openList=todoItems(t,false),doneList=todoItems(t,true)
  const shown=todoTab===0?openList:doneList
  const basis=p.widths[TODO_ID]||Math.max(196,Math.min(276,(width-22)/(visible+1)))
  return <section key={TODO_ID} data-parent={TODO_ID} className="column todoColumn" style={{flexBasis:mobile?'100%':basis}}>
    <header className="columnHeader">
      <ListTodo className="gridicon"/>
      <strong className="grow">Todo</strong>
      {mobile&&(sorting||shown.length>1)&&<button className="sortToggle" aria-pressed={sorting} onClick={()=>sort(!sorting)}>{sorting?'完成':'排序'}</button>}
    </header>
    <div className="segments">
      <button className={todoTab===0?'selected':''} onClick={()=>{stopQuick();sort(false);setTodoTab(0)}}>进行中 {openList.length}</button>
      <button className={todoTab===1?'selected':''} onClick={()=>{stopQuick();sort(false);setTodoTab(1)}}>已完成 {doneList.length}</button>
    </div>
    <div className="tasks">
      {shown.map(todoRowDesktop)}
      {!shown.length&&<p className="empty">{todoTab===0?'随手记下零碎待办，设截止日后会自动出现在「今天」。':'还没有已完成的 Todo'}</p>}
      {!mobile&&adding===TODO_ID?<div className="quick" ref={quick}>
        <input autoFocus value={name} maxLength={2048} onChange={e=>rename(e.target.value)} placeholder="记一件 Todo…" onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing)submitQuick()}}/>
        <button className="icon" title="添加备注与日期" onClick={()=>{open('new',TODO_ID);add(undefined)}}><CalendarDays/></button><button className="icon" title="保存" onClick={submitQuick}><Check/></button><button title="取消" className="icon" onClick={stopQuick}><X/></button>
      </div>:todoTab===0?<button className="add" onClick={()=>quickAdd(TODO_ID)}><span><Plus/></span>添加 Todo</button>:null}
    </div>
    {!mobile&&<div className="splitter" title="拖动调整栏宽，双击复原" onDoubleClick={()=>update({widths:{...p.widths,[TODO_ID]:0}})} onPointerDown={e=>{
      const box=e.currentTarget.parentElement!,w0=box.offsetWidth;let final=w0
      track(e,x=>{final=Math.min(520,Math.max(176,w0+x));box.style.flexBasis=final+'px'},()=>update({widths:{...p.widths,[TODO_ID]:final}}))
    }}/>}
  </section>
 }
 function column(id:Parent,i:number){
  const n=id?t.index.get(id):undefined,key=idOf(id),tasks=t.children(id).filter(c=>id!==null||!isTodoBox(c)),done=tasks.filter(c=>c.done)
  const canAdd=(!n?group===0:t.path(id).length<10)
  const total=tasks.length
  const basis=p.widths[key]||Math.max(176,(width-22-10*(visible-1))/visible)
  return <section key={key} data-parent={key} className={'column '+(!id?'projects':'')} style={{flexBasis:mobile||pin?'100%':basis}}>
    <header data-tauri-drag-region={pin?'true':undefined} className="columnHeader" onWheel={e=>{if(container.current&&Math.abs(e.deltaY)>Math.abs(e.deltaX)&&!e.shiftKey)container.current.scrollLeft+=e.deltaY}}>
      {n?circle(n):<LayoutGrid className="gridicon"/>}
      <strong className="grow" data-tauri-drag-region={pin?'true':undefined} title={n?.title||'我的项目'}>{n?.title||'我的项目'}</strong>
      {mobile&&!pin&&(sorting||tasks.filter(c=>n||statusOf(c)===groups[group]).length>1)&&<button className="sortToggle" aria-pressed={sorting} onClick={()=>sort(!sorting)}>{sorting?'完成':'排序'}</button>}
      {n&&more(n)}
      {pin?<><button title="显示主窗口" className="icon" onClick={()=>panel('show',key)}><PanelsTopLeft/></button><button className="icon" title="窗口设置" onClick={()=>open('settings')}><Settings2/></button><button title="取消固定" className="icon" onClick={()=>panel('close')}><X/></button></>:<>
      {!mobile&&<button className={'icon '+(w.pins.includes(key)?'marked':'')} title={w.pins.includes(key)?'取消固定':'固定到桌面'} onClick={()=>pinIt(id)}><Pin/></button>}
      {n&&!mobile&&<button title="关闭此子项" className="icon" onClick={()=>{ahead([selected]);jump(n.parent,false)}}><X/></button>}</>}
    </header>
    {!n?<div className="segments">{groups.map((g,j)=><button key={g} className={group===j?'selected':''} onClick={()=>{stopQuick();sort(false);update({selected:null,tab:j})}}>{g} {tasks.filter(c=>statusOf(c)===g).length}</button>)}</div>
    :showProgressOf(n.id)?<div className="progress"><span className="ring" style={{'--angle':(total?done.length/total*360:0)+'deg'} as CSSProperties}/><span className="grow">子项 {done.length} / {total}</span><span className="state">{n.done?'✓':'◯'} {statusOf(n)}</span></div>:null}
    <div className="tasks">
      {tasks.filter(c=>n?!c.done:statusOf(c)===groups[group]).map(row)}
      {!n&&group!==0&&!tasks.some(c=>statusOf(c)===groups[group])&&<p className="empty">暂无{groups[group]}的项目</p>}
      {!mobile&&adding===id?<div className="quick" ref={quick}>
        <input autoFocus value={name} maxLength={2048} onChange={e=>rename(e.target.value)} placeholder={id?'子项名称':'项目名称'} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing)submitQuick()}}/>
        <button className="icon" title="添加备注、日期与图标" onClick={()=>{open('new',id);add(undefined)}}><CalendarDays/></button><button className="icon" title="保存" onClick={submitQuick}><Check/></button><button title="取消" className="icon" onClick={stopQuick}><X/></button>
      </div>:canAdd?<button className="add" onClick={()=>quickAdd(id)}><span><Plus/></span>{n?'添加子项':'新建项目'}</button>:n?<p className="caption">已到第十层</p>:null}
      {n&&done.length>0&&!p.hideDone&&<><button className="completed" onClick={()=>fold(closed.includes(key)?closed.filter(i=>i!==key):[...closed,key])}>{closed.includes(key)?<ChevronRight/>:<ChevronDown/>}已完成 {done.length}</button>{!closed.includes(key)&&done.map(row)}</>}
      {n&&<button className="noteLink" onClick={()=>edit(n.id,true)}><SquarePen/>{n.note||'添加备注'}</button>}
    </div>
    {!n&&<div className="base"><small><ChevronRight/>点击名称，可逐层打开子项</small><button onClick={()=>open('trash')}><Trash2/>已删除<span className="grow"/>{t.trash.length}<ChevronRight/></button></div>}
    {!mobile&&!pin&&i<columns.length-1&&<div className="splitter" title="拖动调整栏宽，双击复原" onDoubleClick={()=>update({widths:{...p.widths,[key]:0}})} onPointerDown={e=>{
      const box=e.currentTarget.parentElement!,width=box.offsetWidth;let final=width
      track(e,x=>{final=Math.min(800,Math.max(176,width+x));box.style.flexBasis=final+'px'},()=>update({widths:{...p.widths,[key]:final}}))
    }}/>}
  </section>
 }
 const download=(items=snap.items)=>w.backup(items).then(ok=>{if(ok)tell('已导出备份')}).catch(warn)
 const dialog=(title:string,children:React.ReactNode,className='')=><Dialog title={title} close={close} className={className}>{children}</Dialog>
 const paired=!!(io.connection[0]||io.connection[1])
 const account=useAndroidProfile(io.androidApp,android&&io.usingCloud()?io.connection[1]:'')
 const demo=native&&io.connection[0]===io.demoURL&&!io.connection[1]
 const connect=async(pair:[string,string])=>{
   if(connecting||w.busy)return
   locking(true)
   try{await io.connect(pair);location.reload()}
   catch(e){warn(e);locking(false)}
 }
 const authAvailable=!io.cloud&&!io.offline&&(native||location.port!=='17831')
 const hasAccount=!!io.account
 const credentials=<details className="advanced"><summary>使用设备密钥 <ChevronDown/></summary>
   {native&&<input aria-label="同步服务地址" placeholder="HTTPS 服务地址" value={url} onChange={e=>address(e.target.value)}/>}
   <input aria-label="设备密钥" type="password" autoComplete="off" placeholder="设备密钥" value={token} onChange={e=>secret(e.target.value)}/>
   <button className="soft" disabled={connecting||!token.trim()||(native&&!url.trim())} onClick={()=>connect([native?url.trim():'',token.trim()])}>{connecting?'连接中…':'连接服务'}</button>
 </details>
 const seedButton=(native||io.androidApp)&&paired&&!demo&&w.ready&&snap.revision===0&&<button className="soft" disabled={!!w.draft||w.busy} onClick={()=>io.localSnapshot().then(v=>{seedSource(v);open('seed')}).catch(warn)}>从本机清单开始同步</button>
 const canPair=!!(native||io.androidApp)
 const deviceButton=<button className="primary" onClick={()=>open('account')}><Cloud/>登录或注册</button>
 const syncForm=io.usingCloud()?<>
   <p>已连接云清单。退出登录会撤销本次连接并返回本机清单。</p>
   {seedButton}
   <button className="soft" onClick={()=>io.openCloud().catch(warn)}>在浏览器管理设备</button>
   <button disabled={connecting||w.busy||!!w.draft} onClick={()=>{locking(true);io.disconnectCloud().catch(e=>{warn(e);locking(false)})}}>退出登录并返回本机</button>
   <button className="smalllink" disabled={connecting||w.busy} onClick={()=>connect(['',''])}>仅断开本机连接</button>
  </>:io.community?<CloudPanel locked={w.busy||!!w.draft} revision={snap.revision}/>:io.androidApp?<>{deviceButton}<p>当前清单保存在这台设备。清除应用数据或卸载前，请先导出 JSON 备份。</p></>:io.offline?<p>离线版只保存在当前浏览器。移动文件、更换浏览器或清理浏览数据前，请先导出备份。使用账号同步请打开完整版。</p>:hasAccount?<>{seedButton}<button className="soft" onClick={()=>open('account')}><CircleUserRound/>{io.account?.username} · 账号与设备</button></>:paired?<><p>{demo?'正在与本机网页共享演示清单。断开后回到原来的本机清单。':native?'当前使用服务器清单。本机清单独立保留。':'当前浏览器已连接同步服务。'}</p>
   {seedButton}
   <div className="actions"><button disabled={connecting} onClick={()=>connect(['',''])}>{native?'断开并返回本机':'断开连接'}</button></div></>:<>
   {canPair?deviceButton:authAvailable?<button className="primary" onClick={()=>open('account')}><CircleUserRound/> 登录或注册</button>:<p>当前为演示清单。使用账号请打开已启用登录的服务。</p>}
   {isDesktop&&<button className="soft" disabled={connecting} onClick={()=>connect([io.demoURL,''])}><MonitorSmartphone/>连接本机网页演示</button>}
   {credentials}</>
 if(!w.ready){
   const needsLogin=!paired&&!native&&authAvailable&&w.error.includes('请登录')
   return <div className="bootPage"><div className="boot">
    <img src="/icon.png" width={52}/><h2>ToDoFlow Next</h2>
    {needsLogin?<><SignIn/>{credentials}</>:w.error?<><p role="alert">{w.error}</p>
     {paired&&<small>你的登录状态已保留，联网后点击「重新载入」即可继续同步。</small>}
     {io.emailWeb&&<button className="soft" onClick={()=>io.leaveWeb()}>返回登录页</button>}
     {paired&&<button className="soft" onClick={()=>io.signOut(false)}>断开此设备</button>}
     <button className="soft" onClick={()=>location.reload()}>重新载入</button></>:<small>正在打开清单…</small>}
    {w.message&&<p>{w.message}</p>}</div></div>
 }
 const entry=config?JSON.parse(config).mcpServers['todoflow-next']:null
 const shown=!entry?'':format==='TOML'?'[mcp_servers.todoflow-next]\ncommand = '+JSON.stringify(entry.command)+'\nargs = '+JSON.stringify(entry.args):
   format==='servers'?JSON.stringify({servers:{'todoflow-next':{type:'stdio',...entry}}},null,2):
   format==='命令行'?[entry.command,...entry.args].map(s=>JSON.stringify(s)).join(' ')+' tools\n\n将 tools 换为 todo_list、todo_create、todo_update 或 todo_delete，从标准输入传入 JSON。':config
 const agentUI=<><p>接入支持 MCP 的本机助手，可查询、新建、修改和移入已删除。只连接你信任的客户端。</p>
 {config&&isDesktop?<><label className="option">允许本机 Agent 操作本机清单<input type="checkbox" checked={agent} onChange={e=>{const v=e.target.checked;io.setting('agent-enabled',v).then(()=>allow(v)).catch(warn)}}/></label>
 <p>需要 Node.js 22.23 或更高版本。把下方配置加入客户端后刷新工具。连接服务器时，Agent 仍只操作本机清单。</p>
 {io.profile==='main'&&<><div className="line wrap">{['Codex','Antigravity'].map(client=><React.Fragment key={client}><button disabled={!agent} className="soft" onClick={()=>askRegister(client)}>连接 {client}</button><button className="smalllink" onClick={()=>askRegister('-'+client)}>断开</button></React.Fragment>)}</div>
 {registration&&<div className="line wrap"><span>{registration.startsWith('-')?'仅移除新版的配置':'向客户端添加新版 MCP 配置'} · {registration.replace('-','')}</span>
 <button className="soft" disabled={connecting} onClick={()=>{locking(true);invoke('register',{client:registration.replace('-','').toLowerCase(),add:!registration.startsWith('-')}).then(()=>{tell('配置已更新，请刷新客户端');askRegister('')}).catch(warn).finally(()=>locking(false))}}>确认</button><button onClick={()=>askRegister('')}>取消</button></div>}</>}
 <div className="segments">{['JSON','servers','TOML','命令行'].map(s=><button className={format===s?'selected':''} key={s} onClick={()=>choose(s)}>{s}</button>)}</div>
 <textarea readOnly rows={6} value={shown}/><button className="soft" onClick={()=>navigator.clipboard.writeText(shown).then(()=>tell('已复制 MCP 配置')).catch(warn)}><Copy/>复制配置</button></>:<small>请在桌面应用中配置本机连接。</small>}</>
 function preferences(){
  const revealBackground=android&&p.opacity===0?{opacity:1}:{}
  return dialog(android?'外观与显示':'窗口设置',<>
    <div className="caption">背景</div><div className="themes">{names.map((s,i)=><button key={s} aria-pressed={!p.image&&p.theme===i} onClick={()=>update({theme:i,image:'',...revealBackground})}><span className={'wall t'+i}>{!p.image&&p.theme===i&&<Check/>}</span>{s}</button>)}</div>
    <div className="line"><Files accept="image/*" onPick={f=>io.picture(f,1750).then(image=>update({image,...revealBackground})).catch(warn)}><ImagePlus/>自定义背景</Files>{p.image&&<button className="smalllink" onClick={()=>update({image:''})}>移除图片</button>}</div>
    {p.image&&<label className="option">背景柔化<input type="range" min={0} max={16} value={p.blur} onChange={e=>update({blur:+e.target.value})}/>{p.blur}</label>}
    <label className="option">{android?'背景透明度':'透明度'}<input type="range" min={0} max={100} value={Math.round(100-p.opacity*100)} onChange={e=>update({opacity:1-Number(e.target.value)/100})}/>{Math.round(100-p.opacity*100)}%</label>
    {!mobile&&!pin&&<label className="option">最多显示栏数<select value={p.limit} onChange={e=>update({limit:+e.target.value})}>{[1,2,3,4,5,6].map(i=><option key={i} value={i}>{i} 栏</option>)}</select></label>}
    {isDesktop&&<><label className="option">窗口宽度<input className="width" type="number" min={pin?188:330} max={3500} defaultValue={width} onBlur={e=>e.target.value&&panel('width',e.target.value).catch(warn)} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}/></label>
    <label className="option">窗口置顶<input type="checkbox" checked={p.top} onChange={top}/></label></>}
    <label className="option">深色模式<input type="checkbox" checked={p.dark} onChange={()=>update({dark:!p.dark})}/></label>
    <label className="option">隐藏已完成子项<input type="checkbox" checked={p.hideDone} onChange={()=>update({hideDone:!p.hideDone})}/></label>
    {!android&&<>{(authAvailable||canPair)&&(!paired||hasAccount)&&<button className="soft" onClick={()=>open('account')}><CircleUserRound/>{hasAccount?'账号与设备':'登录或注册'}</button>}
    <div className="line wrap"><button className="soft" onClick={()=>open('sync')}><Database/>同步与备份</button>{!io.androidApp&&<button className="soft" onClick={()=>open('platform')}><MonitorSmartphone/>四端预览</button>}</div>
    {updates.controls}
    <button className="smalllink" onClick={()=>open('changes')}>ToDoFlow Next　{version} · 更新记录 <ChevronRight/></button></>}</>)
 }
 function overlay(){
  const kind=modal?.kind
  if(!kind)return null
  if(android&&(kind==='profile'||kind==='sync')){
    if(io.usingCloud())return null
    return dialog('我的账号',io.androidApp?<><p>{w.error||'清单保存在这台手机上。'}</p>{deviceButton}</>:syncForm)
  }
  if(kind==='account'&&canPair&&!hasAccount)return dialog('云清单账号',<>
    <DeviceLogin disabled={w.busy||!!w.draft} footer={native?<button type="button" className="authExtraLink" onClick={()=>open('customAccount')}>本机账号或自建服务器 <ChevronRight/></button>:undefined}/>
    {!!w.draft&&<p className="authStatus">请先处理未保存的草稿。</p>}
   </>,'authDialog')
  if(kind==='account'||kind==='customAccount')return dialog(hasAccount?'账号与设备':'账号同步',hasAccount?<><Profile disabled={w.busy}/>{seedButton}</>:<SignIn disabled={w.busy}/>)
  if(kind==='settings')return preferences()
  if(kind==='versions')return dialog('版本与更新',android
    ?updates.simpleControls||<div className="ah-version-card"><div className="ah-version-row"><span>当前版本</span><strong>{version}</strong></div></div>
    :<>
      <strong>ToDoFlow　{version}</strong>
      {updates.controls}
      <button className="soft" onClick={()=>open('changes')}>查看更新记录<ChevronRight/></button>
    </>)
  if(kind==='changes')return dialog('更新记录',<>
   {android?<>
    <b>0.4.14　本地优先秒开与离线可用</b>
    <p>启动时直接从本机缓存秒开清单（Android IndexedDB），不再等待网络请求完成；无网状态下同样可查看与编辑，联网后后台自动静默同步并合并。</p>
    <b>0.4.13　隐藏进度条彻底精简、拖动排序零刷新</b>
    <p>隐藏项目进度条时一并隐藏「进行中 / 已完成 / 已暂停」状态栏（安卓项目详情页可在「···」菜单内直接标记完成/重新打开）。移除列表行上会导致落位后整表重新淡入的级联动画，并优化松手提交与 React 重排的帧同步，拖动落位彻底零刷新、零闪烁。</p>
    <b>0.4.12　项目进度条开关、全端备注角标与放大、修复详情遮挡</b>
    <p>每个项目的「···」菜单与「编辑详情」新增「显示进度条」开关（本机保存并随备份保留）。项目列表、子项与项目详情页统一隐藏正文备注，改为可点击的备注角标/按钮。备注编辑新增「放大 / 返回详情」全高模式，点击角标直接放大查看。修复详情弹窗内 flex 压缩导致「选择日期 / 添加时间」被底部栏遮挡的问题，并修正键盘焦点滚动容器与日历自动滚入。</p>
    <b>0.4.11　新建/保存确定动画丝滑化</b>
    <p>新建与编辑确定改为 0ms 乐观渲染并立即播放顺滑收起动画（不再等待网络请求结束才消失）；移除新建面板与编辑弹窗在键盘收起期间的模糊重绘开销；新条目平滑浮入列表。</p>
    <b>0.4.10　零卡顿拖动、右下角悬浮加号、Todo 配色与备注角标</b>
    <p>拖动改为缓存坐标并乐观提交排序（彻底消除邻居让位卡顿与松手回跳）；新建加号移至右下角拇指悬浮区并取消多余排序/折叠按钮；修复编辑备注时弹窗遮挡，手机端 Todo 备注收起为角标；Todo 取消图标选择，新增 9 款柔和卡片配色。</p>
    <b>0.4.9　自由悬浮拖动、液态玻璃质感与高帧率弹簧动效</b>
    <p>重做长按拖动为真正的「拿起浮起、自由拖行」物理体验（保留原卡清晰度、取消丑陋虚线空白洞、加入水平速度倾角与平滑让位/回弹落位）；全面升级液态毛玻璃卡片与悬浮底栏、iOS 风格滑动分段胶囊、跟手左右切栏、底部抽屉弹簧进场与列表级联入场动画。</p>
    <b>0.4.8　拖动排序、新建面板与整体 UI 精修</b>
    <p>重做安卓长按拖动排序交互（按住微压反馈、虚线占位槽、指示线、边缘自动滚动与落位回弹动画）；新建 Todo / 项目改为贴合键盘的底部面板并新增「今天 / 明天」快捷标签；整体提升卡片亮度、层次阴影、逾期徽标、底栏弹性过渡与勾选反馈。</p>
    <b>0.4.7　登录持久化、Todo 与体验全面优化</b>
    <p>登录状态改用 Android Keystore 加密持久化（90 天滑动续期，杀后台与重启不掉线）；新增 Todo 与底栏 4 栏左右滑动切换；个人资料独立成页并支持相册直达与拖动缩放裁剪头像；支持长按直接拖动排序；优化弹窗动画流畅度；截止日期新增「今天」与自定义日历；移除「今天」红点。</p>
   </>:<>
    <b>0.4.10　本地优先秒开与离线可用</b>
    <p>桌面端（SQLite）与网页端（localStorage）缓存按账号隔离的清单快照，启动时直接秒开并支持离线编辑，联网后后台静默同步。</p>
    <b>0.4.9　隐藏进度条彻底精简、拖动落位帧同步优化</b>
    <p>隐藏项目进度条时一并隐藏展开栏的「进行中 / 已完成 / 已暂停」整行状态条；拖动落位改为等待 DOM 重排提交后再移除占位与浮层，避免闪烁。</p>
    <b>0.4.8　项目进度条开关、备注放大编辑与详情弹窗防遮挡</b>
    <p>每个项目的「···」菜单与「编辑详情」新增「显示进度条」开关，可单独隐藏项目卡片与展开栏的进度环与子项计数（本机保存并随备份保留）。备注栏新增「放大 / 返回详情」全高编辑模式。修复编辑弹窗内表单项压缩导致「选择日期 / 添加时间」被底部栏遮挡的问题。</p>
    <b>0.4.7　Todo 卡片配色、防遮挡编辑弹窗与零卡顿拖动</b>
    <p>Todo 取消图标选择，新增 9 款柔和卡片配色（默认保持纯净）；编辑弹窗改为固定顶/底栏加独立滚动体；拖动排序改为缓存坐标与乐观落位。</p>
    <b>0.4.6　登录持久化、Todo 与自定义日历</b>
    <p>桌面端会话持久化到本机 SQLite（90 天活跃自动滑动续期，关闭重开不掉线）；新增左侧 Todo 列；截止日期新增「今天」快捷按钮与自定义月历；支持按平台独立识别 GitHub Release 版本号。</p>
   </>}
   {android&&<>
    <b>0.4.6　四端统一邮箱登录与界面优化（桌面保持 0.4.5）</b>
    <p>移除 Google 登录与浏览器跳转，网页、Windows、macOS 和 Android 统一为应用内邮箱注册与登录界面。注册需设置独立密码并输入 6 位邮箱验证码；验证完成后，登录可自由选择密码或验证码，并支持忘记密码重置。</p>
   </>}
   <b>0.4.5　安卓首页分组切换</b>
   <p>修复安卓首页切换「进行中 / 已完成 / 已暂停」时整页闪烁重绘的问题，改为仅切换并动画下方列表区域，标题与标签栏保持静止。后续各端版本号独立递增。</p>
   <b>0.4.4　登录与今天 · 测试版</b>
   <p>支持 Google 和普通邮箱注册。验证邮件后可在原页面继续，授权后返回应用自动连接。邮箱验证码在服务启用后可用。桌面新增「今天」，可定位到原项目。减少窗口切换时的重复读取。</p>
   {android&&<>
    <b>0.4.3　清单合并</b><p>首次合并保留云端顺序，手机新增的事项按原顺序排在后面。修复旧清单中重复序号导致的冲突误报。</p>
    <b>0.4.2　账号与登录</b><p>这台手机会自动核验登录。设置页显示 Google 头像和昵称，没有头像时显示首字。</p>
    <b>0.4.1　精简安卓界面</b><p>用右上角的加号快速添加，点项目名称进入清单。登录后自动同步，设置中可以直接粘贴 AI 清单。</p>
   </>}
   <b>0.4.0　账号与云同步预览</b>
   <p>离线即可使用。新服务支持 Google、已验证邮箱和首次合并。版本使用统计可在设置中自主开启。</p>
   <b>0.3.3　Android 项目与清单</b>
   <p>新建项目移至顶部。进入项目后，可在同一页展开多级子项。「今天」汇总到期事项。邮箱登录与 AI 清单导入移至设置。新版云清单的密码至少 6 位。</p>
   <b>0.3.2　邮箱登录与更新提醒</b>
   <p>Android 新建与编辑改用底部面板，键盘弹出时按可用空间调整。点标题进入子项，点「排序」后拖动右侧手柄。</p>
   <p>使用邮箱和 ToDoFlow 专用密码登录。应用启动后检查官网和 GitHub 的新版本，窗口设置中也可手动检查。</p>
   <b>0.3.1　云清单</b>
   <p>Windows、Mac、Android 可通过系统浏览器登录并连接同一份云清单。闲置时减少查询，回到应用时检查更新。</p>
   <b>0.3.0　账号与设备</b>
   <p>登录同一服务器上的同一账号，桌面、网页和手机布局共享清单。不同账号的待办与草稿分开保存。可移除单台设备，也可改密并让全部设备退出。</p>
   <b>0.2.0　同步与恢复</b>
   <p>可以连接本机网页演示，或使用设备密钥访问独立同步服务。不同事项的修改可自动合并，发生冲突时保留草稿。</p>
   <p>导出备份包含背景、栏宽、卡片高度和桌面小窗。恢复时可选择一并还原外观。</p>
   <p>记住桌面窗口位置和大小。AI 连接支持单独配置 Codex 和 Antigravity。</p>
   <b>0.1.0　四端预览</b><p>桌面使用多栏，手机使用单栏和路径导航。通过右上角的四端预览切换布局。</p>
   </>)
  if(kind==='platform')return dialog('四端预览',<><p>在独立窗口中试用不同的布局。各窗口共用当前清单，可以同时查看修改。</p><div className="choices">{platforms.map(([id,label],i)=><button key={id} onClick={()=>{panel('preview',id,'ToDoFlow · '+label+' 预览').catch(warn);close()}}>{i<2?<Monitor/>:<Smartphone/>}{label}<ChevronRight/></button>)}</div></>)
  if(kind==='windows')return dialog('桌面小窗',<>
    <div className="choices">{[null,...t.rows.filter(n=>t.active(n.id)&&(w.pins.includes(n.id)||path.includes(n.id))).map(n=>n.id)].map(id=><button key={idOf(id)} onClick={()=>pinIt(id)}><Pin className={w.pins.includes(idOf(id))?'marked':''}/>{id?t.index.get(id)?.title:'我的项目'}<span className="grow"/>{w.pins.includes(idOf(id))?'取消固定':'固定'}</button>)}</div>
    {isDesktop&&w.pins.length>0&&<button className="soft" onClick={()=>{close();panel('hide')}}><PanelTopClose/>收起主窗口</button>}</>)
  if(kind==='seed'&&seed)return dialog('复制到空服务器？',<>
    <p>将把本机 {seed.items.length} 项（含备注和已删除分支）复制到 {io.connection[0]}。自定义图片、外观和连接设置留在本机。连接期间的后续修改只写入服务器。</p>
    <div className="actions"><button onClick={()=>open('sync')}>取消</button>
    <button className="primary" disabled={connecting||!seed.items.length} onClick={async()=>{
      locking(true)
      try{await io.seedEmptyServer(seed);await w.refresh();close();tell('已复制到服务器')}catch(e){warn(e)}finally{locking(false)}
    }}>确认复制</button></div></>)
  if(kind==='sync')return dialog('同步与备份',<>
    <div className="line"><Database/>{io.cloud||io.usingCloud()?'我的云清单':io.offline?'离线存储':hasAccount?'账号清单':demo?'本机网页演示':paired?'已连接服务器':native?'本机 SQLite':'本机网页演示'} · 版本 {snap.revision}<button className="icon" aria-label="刷新清单" onClick={()=>w.draft?open('draft'):w.refresh().then(()=>tell('已检查更新'))}><RefreshCw/></button></div>
    <div className="line wrap"><button className="soft" onClick={()=>download()}><Download/>导出备份</button><Files accept=".json" onPick={async f=>{try{if(f.size>64000000)throw Error('备份超过 64 MB');restoreLayout(false);prepare(fromMac(JSON.parse(await f.text())));open('import')}catch(e){warn(e)}}}><FileUp/>从备份恢复</Files></div>{syncForm}</>)
  if(kind==='import'&&stage)return dialog('从备份恢复？',<>
   <p>共 {stage.items.length} 项，含 {stage.items.filter(n=>n.deleted).length} 个已删除分支。{io.localOnly()?'将替换当前清单，建议先导出备份。':'备份以外的现有项目将移入已删除。'}</p>
   {io.profile==='main'&&<label className="option"><span>同时恢复外观、栏宽和浏览位置{isDesktop?'，打开 '+decodeAppearance(stage).windows.size+' 个固定小窗':''}</span><input type="checkbox" checked={layout} onChange={e=>restoreLayout(e.target.checked)}/></label>}
   {stage.warnings.slice(0,2).map((s,i)=><small key={i}>{s}</small>)}
   <div className="actions"><button onClick={()=>download()}>导出当前备份</button><button className="primary" onClick={async()=>{
    const ids=new Set(stage.items.map(t=>t.id))
    const rest=io.localOnly()?[]:t.rows.filter(n=>!ids.has(n.id)).map(n=>({...n,deleted:n.deleted||(!n.parent||ids.has(n.parent)?Date.now():null)}))
    try{if(await w.restore(stage,[...stage.items,...rest],layout)){close();tell('已从备份恢复')}}catch{tell('清单已写入，部分本机外观未能恢复')}
   }}>确认恢复</button></div></>)
  if(kind==='ai')return <AI selected={selected} items={t.rows} close={close} importRows={rows=>action({kind:'create',rows})} agent={android?null:agentUI}/>
  if(kind==='search')return dialog('搜索',<><input autoFocus type="search" placeholder="搜索 Todo、项目、子项和备注" value={search} onChange={e=>query(e.target.value)}/><div className="choices">{t.rows.filter(n=>!isTodoBox(n)&&t.active(n.id)&&(n.title+' '+n.note).toLowerCase().includes(search.trim().toLowerCase())).map(n=><button key={n.id} onClick={()=>locate(n)}>{n.parent===TODO_ID?<ListTodo/>:<Badge item={n} img={local.images[n.id]}/>}<span className="grow">{n.title}<small>{n.parent===TODO_ID?'Todo':t.path(n.id).slice(0,-1).map(r=>r.title).join(' › ')||statusOf(n)}</small></span><ChevronRight/></button>)}</div></>)
  if(kind==='trash')return dialog('已删除',<div className="choices">{!t.trash.length&&<p>暂无已删除的事项</p>}{t.trash.map(n=><button key={n.id} onClick={()=>action({kind:'restore',id:n.id})}><Undo2/><span className="grow">{n.title}<small>{t.below(n.id).length} 个子项 · {new Date(n.deleted!).toLocaleDateString()}</small></span>恢复</button>)}</div>)
  if(kind==='more')return dialog('更多操作',<div className="choices">
    {(authAvailable||canPair)&&(!paired||hasAccount)&&<button onClick={()=>open('account')}><CircleUserRound/>{hasAccount?'账号与设备':'登录或注册'}</button>}
    <button onClick={()=>{w.history();close()}}><Undo2/>撤销</button><button onClick={()=>{w.history(true);close()}}><Redo2/>重做</button>
    <button onClick={()=>open('sync')}><Cloud/>同步与备份</button><button onClick={()=>open('trash')}><Trash2/>已删除</button>{!io.androidApp&&<button onClick={()=>open('platform')}><MonitorSmartphone/>四端预览</button>}
    {!io.isPhone&&<button onClick={()=>open('windows')}><PanelsTopLeft/>桌面小窗</button>}
    <button onClick={()=>open('settings')}><Settings2/>窗口设置</button></div>)
  if(kind==='draft'&&w.draft){
    const buttons=<div className="choices">
      <button onClick={()=>download(w.draft!.items)}><Download/>导出草稿</button>
      <button disabled={w.busy} onClick={async()=>{if(await w.write(w.draft!.items,'normal',w.draft!))close()}}>重试保存</button>
      <button disabled={w.busy} className="danger" onClick={()=>open('discard')}>放弃草稿</button>
    </div>
    return dialog(w.draft.queued?'修改已保存在本机':'未同步的修改',<>
      <p>{w.draft.queued?'可以继续编辑。恢复联网后将自动重试，同一事项有冲突时会提醒你核对。':w.error||'请先导出草稿，再重试保存或核对差异。'}</p>
      {!w.draft.queued&&w.draft.ancestor&&(io.usingCloud()||io.emailWeb)
        ?<Review resolve={w.resolveDraft} close={close}>{buttons}</Review>:buttons}
    </>)
  }
  if(kind==='discard')return dialog('放弃未保存的草稿？',<div className="actions"><button onClick={close}>取消</button><button className="danger" onClick={()=>w.clearDraft().then(ok=>{if(ok)close()})}>确认放弃</button></div>)
  if(kind==='edit'||kind==='note'||kind==='new'){
   const creating=kind==='new'
   if(!creating&&!item)return null
   return <Editor creating={creating} parent={creating?target:item!.parent} focusNote={kind==='note'} defaultNoteExpanded={android&&kind==='note'} image={creating?undefined:local.images[item!.id]} showProgress={creating?true:showProgressOf(item!.id)} item={creating?make(name,target,{color:android&&!target?projectColor(t.children(null).filter(c=>!isTodoBox(c)).length):0,deadline:android?quickDue:null}):item} close={()=>{setQuickDue(null);close()}} submit={async(it,img,showProgress)=>{
    const {id,title,note,color,character,symbol,deadline}=it
    if(!creating&&JSON.stringify(item)!==JSON.stringify(modal?.original))return tell('事项已在另一端修改，请重新打开后编辑')
    const op:Action=creating?{kind:'create',rows:[it]}:{kind:'edit',id,patch:{title,note,color,character,symbol,deadline}}
    if(android){
      const oldImg=local.images[id]
      const prevShow=showProgressOf(id)
      setQuickDue(null)
      if(showProgress!==undefined)setProgressVisible(id,showProgress)
      if(creating){
        if(it.parent===TODO_ID){setTodoTab(0);switchPage('todo')}
        else if(!it.parent){switchPage('projects');update({selected:null,tab:0})}
        else if(page!=='projects'||!selected||!t.path(it.parent).some(n=>n.id===selected))jump(t.path(it.parent)[0].id)
        light(id)
      }
      close()
      const ok=await w.apply(op)
      if(!ok&&showProgress!==undefined)setProgressVisible(id,prevShow)
      if(ok&&img!==oldImg){
        const images={...local.images};if(img)images[id]=img;else delete images[id];w.extras({...local,images})
      }
      return
    }
    if(await w.apply(op)){
      if(showProgress!==undefined)setProgressVisible(id,showProgress)
      const images={...local.images};if(img)images[id]=img;else delete images[id];w.extras({...local,images})
      close()
    }
   }}/>
  }
  if(!item)return null
  const n=item,id=item.id
  if(kind==='move')return <Move items={t.rows} item={item} close={close} move={into=>action({kind:'move',id,into})}/>
  if(kind==='complete')return dialog('还有未完成的子项',<><p>「{n.title}」下还有 {t.below(id).filter(c=>!c.done).length} 个未完成的子项。</p><div className="actions wrap"><button onClick={close}>取消</button><button className="soft" onClick={()=>action({kind:'toggle',id})}>仅关闭本项</button><button className="primary" onClick={()=>action({kind:'toggle',id,all:true})}>连同子项完成</button></div></>)
  if(kind==='remove')return dialog('移入已删除？',<><p>「{n.title}」和 {t.below(id).length} 个子项将一起移入已删除，之后可以恢复。</p><div className="actions"><button onClick={close}>取消</button><button className="danger" onClick={()=>action({kind:'remove',id})}>移入已删除</button></div></>)
  const inTodo=n.parent===TODO_ID
  const peers=t.children(n.parent).filter(c=>(n.parent!==null||!isTodoBox(c))&&statusOf(c)===statusOf(n)),at=peers.indexOf(n)
  return <div className="shade clear" onClick={e=>{if(e.target===e.currentTarget)close()}}><div className="popover choices" style={{left:Math.max(6,Math.min(width-198,modal!.x!-20)),top:Math.max(6,Math.min(innerHeight-384,modal!.y!+6))}}>
   {android&&!inTodo&&selected!==id&&<button onClick={()=>jump(id)}><LayoutGrid/>{n.parent?'单独查看此分支':'打开项目'}</button>}
   <button onClick={()=>edit(id)}><SquarePen/>编辑详情</button>
   {android&&!inTodo&&<button onClick={()=>{if(!n.done&&t.below(id).some(c=>!c.done))open('complete',id);else action({kind:'toggle',id})}}><Check/>{n.done?'重新打开':'标记完成'}</button>}
   {!inTodo&&<button onClick={()=>{if(android){close();quickAdd(id)}else open('new',id)}} disabled={t.path(id).length>=10}><Plus/>添加子项</button>}
   <button onClick={()=>edit(id)}><CalendarDays/>截止日期</button>
   {!inTodo&&(!n.parent||path.includes(id))&&<button onClick={()=>{setProgressVisible(id,!showProgressOf(id));close()}}>{showProgressOf(id)?<EyeOff/>:<Eye/>}{showProgressOf(id)?'隐藏进度条':'显示进度条'}</button>}
   {!n.parent&&!n.done&&<button onClick={()=>action({kind:'pause',id})}>{n.paused?<Play/>:<Pause/>}{n.paused?'继续项目':'暂停项目'}</button>}
   <button disabled={at<=0} onClick={()=>action({kind:'reorder',id,anchor:peers[at-1].id,after:false})}><ArrowUp/>上移</button>
   <button disabled={at>=peers.length-1} onClick={()=>action({kind:'reorder',id,anchor:peers[at+1].id,after:true})}><ArrowDown/>下移</button>
   {inTodo?<button onClick={()=>action({kind:'move',id,into:null})}><LayoutGrid/>转为项目</button>:<button onClick={()=>action({kind:'move',id,into:TODO_ID})}><ListTodo/>移入 Todo</button>}
   <button onClick={()=>open('move',id)}><FolderInput/>{inTodo?'移入项目…':'移动到…'}</button>
   {!io.isPhone&&!inTodo&&<button onClick={()=>{pinIt(id);close()}}><Pin/>{w.pins.includes(id)?'取消固定':'固定到桌面'}</button>}
   <button className="danger" onClick={()=>open('remove',id)}><Trash2/>移入已删除</button>
  </div></div>
 }
 return <main data-theme={android?p.theme:undefined} data-photo={android&&p.image?'true':undefined} className={[system,mobile?'mobile':'',pin?'pinned':'',native&&mac&&!preview&&!pin?'traffic':'',p.dark?'dark':''].join(' ')} style={{'--opacity':p.opacity} as CSSProperties}>
   <div className={'backdrop t'+p.theme} style={{opacity:p.opacity,...(p.image?{backgroundImage:'url('+io.imageURI(p.image)+')',filter:'blur('+p.blur+'px)',transform:'scale(1.06)'}:{})}}>
   {!p.image&&p.theme!==4&&(android?<AndroidWaves/>:<svg preserveAspectRatio="none" viewBox="0 0 1100 660"><path d="M-100 252 Q150 515 510 350 T1200 142 L1200 790 H-100Z"/><path d="M-80 338 Q220 658 555 422 T1210 270 L1210 750 H-80Z"/><path d="M-60 498 Q220 724 575 501 T1200 381 L1200 768 H-60Z"/></svg>)}
   </div>
   {android?<AndroidHome account={account} w={w} t={t} selected={selected} group={group} page={page} todoTab={todoTab} setTodoTab={setTodoTab}
    profileOpen={profileOpen} setProfileOpen={setProfileOpen} onLogout={()=>{locking(true);io.disconnectCloud().catch(e=>{warn(e);locking(false)})}} switchPage={switchPage}
    open={open} jump={jump} add={quickAdd} menu={menu} circle={circle} action={action} sorting={sorting} sort={sort}
    flash={flash} locate={locate} connected={!!io.cloud||paired} canLogin={canPair||authAvailable}
    notice={<>{updates.notice}{(w.error||w.draft)&&<button className="banner" onClick={()=>open(w.draft?'draft':'sync')}>{w.draft?.queued?'已存本机，联网后自动同步':w.draft?'有未同步的修改，点击处理':w.error}<ChevronRight/></button>}</>}/>:<>
   {!pin&&<nav data-tauri-drag-region className="topbar">
     <b data-tauri-drag-region>ToDoFlow</b>
     <button className="icon" title={todayView?'返回项目':'上一级'} disabled={!selected&&!todayView&&!todoView} onClick={back}><ChevronLeft/></button><button className="icon forward" title="前进" disabled={todayView||todoView||!future.length} onClick={forward}><ChevronRight/></button>
     <span data-tauri-drag-region className="grow"/>
     {mobile&&<button className="todayTab" aria-pressed={todoView} title="Todo" aria-label="Todo" onClick={()=>{sort(false);showToday(false);showTodoView(!todoView)}}><ListTodo/><span>Todo</span></button>}
     <button className="todayTab" aria-pressed={todayView} title="今天" aria-label={'今天，'+agenda.due.length+' 项'} onClick={()=>{sort(false);showTodoView(false);showToday(!todayView)}}><CalendarDays/><span>今天</span>{agenda.due.length>0&&<small>{agenda.due.length}</small>}</button>
     {io.cloud&&<button className="accountBtn" aria-label="我的云清单" title="同步与设备" onClick={()=>open('sync')}><Cloud/><span>{mobile?'云端':'我的云清单'}</span></button>}
     {canPair&&(io.usingCloud()||mobile&&!paired)&&<button className="accountBtn" aria-label={paired?'我的云清单':'登录或注册'} onClick={()=>open(paired?'sync':'account')}><Cloud/><span>{paired?(mobile?'云端':'我的云清单'):'登录'}</span></button>}
     {!mobile&&authAvailable&&(!paired||hasAccount)&&<button className="accountBtn" onClick={()=>open('account')} title={hasAccount?'账号与设备':'登录或注册'}><CircleUserRound/><span>{io.account?.username||'登录'}</span></button>}
     <button className="ai" onClick={()=>open('ai')}><Sparkles/> AI</button>
     <button className="icon" title="搜索" onClick={()=>{query('');open('search')}}><Search/></button>
     {!mobile&&<><button className="icon" title="四端预览" onClick={()=>open('platform')}><MonitorSmartphone/></button>
      {isDesktop&&<button className={'icon '+(p.top?'marked':'')} title="主窗口置顶" onClick={top}><Pin/></button>}</>}
     <button className="icon" title="窗口设置" onClick={()=>open('settings')}><Settings2/></button>
     {!mobile&&<button className="windowBtn" onClick={()=>open('windows')}><PanelsTopLeft/>桌面小窗{w.pins.length?' '+w.pins.length:''}</button>}
   </nav>}
   {updates.notice}
   {(w.error||w.draft)&&<button className="banner" onClick={()=>open(w.draft?'draft':'sync')}>{w.draft?.queued?'已存本机，联网后自动同步':w.draft?'有未同步的修改，点击处理':w.error}<ChevronRight/></button>}
   {todayView?<Today tree={t} agenda={agenda} busy={w.busy} onToggle={toggle} onLocate={locateToday} onEdit={n=>edit(n.id)} onClose={()=>showToday(false)}/>:
   <div ref={container} className="board" onWheel={e=>{if(e.shiftKey&&Math.abs(e.deltaY)>Math.abs(e.deltaX)){e.currentTarget.scrollLeft+=e.deltaY}}}>
    {!pin&&!mobile&&todoColumn()}
    {pin&&!t.active(selected)?<button className="soft" onClick={()=>panel('close')}>此项已被删除，关闭小窗</button>:todoView?todoColumn():(mobile&&!pin?[selected]:columns).map(column)}
    {!mobile&&!pin&&columns.length<visible&&<div className="welcome"><div className="emptyGlyph"><ChevronsRight/></div>{io.cloud&&snap.items.length===0?<><b>开始你的第一份清单</b><span>在左侧添加 Todo 或新建项目，或从其他设备导入备份。</span><button className="soft" onClick={()=>open('sync')}><FileUp/>导入备份</button></>:<><b>选择{selected?'子项':'项目'}，展开下一栏</b><span>点击名称逐层查看，点击圆圈标记完成</span></>}</div>}
   </div>}
   {!pin&&<footer><div ref={bar} className="crumb grow">{todayView?<><button onClick={()=>showToday(false)}><LayoutGrid/>我的项目</button><span className="current">›　今天</span></>:todoView?<><button onClick={()=>showTodoView(false)}><LayoutGrid/>我的项目</button><span className="current">›　Todo</span></>:path.map((id,i)=><button className={i===path.length-1?'current':''} key={idOf(id)} onClick={()=>jump(id)}>{i?<ChevronRight/>:<LayoutGrid/>}<span>{id?t.index.get(id)?.title:'我的项目'}</span></button>)}</div>
    {mobile&&!todayView&&!todoView&&t.path(selected).length<10&&<button className="fab" title="添加" onClick={()=>quickAdd(selected)}><Plus/></button>}
    {mobile&&todoView&&<button className="fab" title="添加 Todo" onClick={()=>quickAdd(TODO_ID)}><Plus/></button>}
    {!mobile&&<button className="syncbtn" title="同步与备份" onClick={()=>open('sync')}><span/>{w.draft?.queued?'待同步':w.draft?'有草稿':w.error?'连接异常':w.busy?'保存中':io.cloud||io.usingCloud()?'云端已同步':io.offline?'离线已保存':demo?'演示已同步':paired?'已同步':native?'本机已保存':'演示已同步'}</button>}
    <button className="icon" title="更多操作" onClick={()=>open('more')}><MoreHorizontal/></button></footer>}
   </>}
   {android&&adding!==undefined&&(()=>{
     const todayIso=today()
     const tmr=new Date();tmr.setDate(tmr.getDate()+1)
     const tmrIso=today(tmr)
     const isTodoNew=adding===TODO_ID
     const titleText=isTodoNew?'新 Todo':adding?'新子项':'新项目'
     const placeholder=isTodoNew?'记一件待办…':adding?'下一步要做什么…':'给项目起个名字…'
     return <div className={'shade ah-compose-shade'+(composeClosing?' closing':'')} onClick={e=>{if(e.target===e.currentTarget)void (name.trim()?submitQuick():stopQuick())}}>
       <div role="dialog" aria-modal="true" aria-label={isTodoNew?'添加 Todo':adding?'添加子项':'新建项目'} className={'ah-compose'+(composeClosing?' closing':'')}>
         <div className="ah-compose-top">
           <span className="ah-compose-pill">{titleText}</span>
           <button type="button" className="ah-compose-x" aria-label="取消" onClick={stopQuick}><X/></button>
         </div>
         <div className="ah-compose-input-wrap">
           <span className="ah-compose-dot" aria-hidden="true"/>
           <input autoFocus value={name} maxLength={2048} enterKeyHint="done"
             aria-label={isTodoNew?'Todo 内容':adding?'子项名称':'项目名称'}
             placeholder={placeholder}
             onChange={e=>rename(e.target.value)}
             onKeyDown={e=>{
               if(e.key==='Enter'&&!e.nativeEvent.isComposing&&e.nativeEvent.keyCode!==229){e.preventDefault();if(name.trim())void submitQuick()}
             }}/>
         </div>
         <div className="ah-compose-bar">
           <div className="ah-compose-chips">
             <button type="button" className={'ah-chip'+(quickDue===todayIso?' active':'')} onClick={()=>setQuickDue(quickDue===todayIso?null:todayIso)}>今天</button>
             <button type="button" className={'ah-chip'+(quickDue===tmrIso?' active':'')} onClick={()=>setQuickDue(quickDue===tmrIso?null:tmrIso)}>明天</button>
             <button type="button" className="ah-chip" aria-label="详情" disabled={w.busy} onClick={()=>{const due=quickDue;open('new',adding);setQuickDue(due);add(undefined)}}><CalendarDays/><span>详情</span></button>
           </div>
           <button type="button" aria-label="保存" className={'ah-save'+(name.trim()?' ready':'')} disabled={!name.trim()||w.busy||composeClosing} onClick={submitQuick}>
             <ArrowUp/><span>添加</span>
           </button>
         </div>
       </div>
     </div>
   })()}
   {mobile&&!android&&adding!==undefined&&<Dialog title={adding===TODO_ID?'添加 Todo':adding?'添加子项':'新建项目'} close={stopQuick} outside={submitQuick}>
     <input autoFocus value={name} maxLength={2048} enterKeyHint="done" placeholder={adding===TODO_ID?'记一件 Todo…':adding?'子项名称':'项目名称'} onChange={e=>rename(e.target.value)} onKeyDown={e=>{
       if(e.key==='Enter'&&!e.nativeEvent.isComposing&&e.nativeEvent.keyCode!==229){e.preventDefault();if(name.trim())void submitQuick()}
     }}/>
     <div className="actions quickActions">
       <button className="soft" disabled={w.busy} onClick={()=>{open('new',adding);add(undefined)}}><CalendarDays/>详情</button>
       <span className="grow"/><button disabled={w.busy} onClick={stopQuick}>取消</button>
       <button className="primary" disabled={!name.trim()||w.busy} onClick={submitQuick}>保存</button>
     </div>
   </Dialog>}
   {overlay()}{mobile&&w.draft&&!w.draft.queued&&w.error&&(adding!==undefined||['new','edit','note'].includes(modal?.kind||''))&&<div className="toast" role="alert">修改已存为草稿，请关闭面板后点顶部提示重试</div>}{w.message&&<div role="status" className="toast">{w.message}</div>}
 </main>
}
if(io.emailWeb&&(!io.cloud||!io.webToken))io.leaveWeb()
else createRoot(document.getElementById('root')!).render(<App/>)

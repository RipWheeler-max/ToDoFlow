import {useEffect,useRef,useState,type ReactNode} from 'react'
import {Camera,Brush,Mountain,Music,Folder,House,Briefcase,Code,BookOpen,Plane,Heart,ShoppingBag,Star,Flag,Coffee,Headphones,Lightbulb,Globe,TreePine,Gift,Bike,Calendar,GraduationCap,Laptop,Compass,Leaf,Film,Dumbbell,Palette,Sun,Car,Clock,Check,X,ImagePlus,FileUp,ChevronRight,ChevronLeft,Copy,FolderOpen,Sparkles,Maximize2,Minimize2} from 'lucide-react'
import {type Item,type Parent,TODO_ID,isTodoBox,tree,outline,make,today} from './model.ts'
import {imageURI,picture} from './io.ts'
export const colors=['#3399ef','#f79335','#16ae95','#fa6f83','#a978eb','#4471dd','#eeb13b','#83b84a','#bf8769','#81909f']
const symbols={camera:Camera,brush:Brush,mountain:Mountain,music:Music,folder:Folder,house:House,briefcase:Briefcase,code:Code,book:BookOpen,plane:Plane,heart:Heart,bag:ShoppingBag,star:Star,flag:Flag,coffee:Coffee,headphones:Headphones,bulb:Lightbulb,globe:Globe,tree:TreePine,gift:Gift,bike:Bike,calendar:Calendar,school:GraduationCap,laptop:Laptop,compass:Compass,leaf:Leaf,film:Film,fitness:Dumbbell,palette:Palette,sun:Sun,car:Car,clock:Clock}
export function Badge({item,img}:{item:Item,img?:string}){
 const alias:Record<string,string>={airplane:'plane',desktopcomputer:'laptop',paintbrush:'brush',graduationcap:'school',lightbulb:'bulb',bicycle:'bike'}
 const key=item.symbol?.split('.')[0]||'folder'
 const Glyph=symbols[(alias[key]||key) as keyof typeof symbols]||Folder
 return <span className="badge" style={{backgroundColor:colors[item.color]}}>{item.character||(img&&!item.symbol?<img src={imageURI(img)}/>:<Glyph size={17}/>)}</span>
}
export function Dialog({title,close,children,wide=false,outside=close,className=''}:{title:string;close:()=>void;children:ReactNode;wide?:boolean;outside?:()=>void;className?:string}){
 return <div className="shade" onClick={e=>{if(e.target===e.currentTarget)outside()}}><section className={'dialog'+(wide?' wide':'')+(className?' '+className:'')} role="dialog" aria-modal="true" aria-label={title}><header><strong>{title}</strong><button className="icon" title="关闭" onClick={close}><X/></button></header>{children}</section></div>
}
export function Files({accept,onPick,children}:{accept:string;onPick:(f:File)=>void;children:ReactNode}){
 const input=useRef<HTMLInputElement>(null)
 return <><input type="file" ref={input} accept={accept} hidden onChange={e=>{const f=e.target.files?.[0];if(f)onPick(f);e.target.value=''}}/><button className="soft" onClick={()=>input.current?.click()}>{children}</button></>
}
function formatDateLabel(iso:string){
 const [y,m,d]=iso.slice(0,10).split('-').map(Number)
 const dt=new Date(y,m-1,d)
 return `${y}年${m}月${d}日 · 周${'日一二三四五六'[dt.getDay()]}`
}
function addDays(offset:number){
 const d=new Date();d.setDate(d.getDate()+offset)
 return today(d)
}
const hours=Array.from({length:24},(_,i)=>String(i).padStart(2,'0'))
const minutesBase=Array.from({length:12},(_,i)=>String(i*5).padStart(2,'0'))
function DeadlinePicker({value,onChange}:{value:string|null;onChange:(v:string|null)=>void}){
 const todayIso=today()
 const tomorrowIso=addDays(1)
 const nextWeekIso=addDays(7)
 const dayPart=value?value.slice(0,10):''
 const timePart=value&&value.includes('T')?value.slice(11,16):''
 const [open,setOpen]=useState(false)
 const calRef=useRef<HTMLDivElement>(null)
 useEffect(()=>{
   if(!open)return
   const id=requestAnimationFrame(()=>calRef.current?.scrollIntoView({block:'nearest',behavior:'smooth'}))
   return()=>cancelAnimationFrame(id)
 },[open])
 const initial=dayPart?new Date(Number(dayPart.slice(0,4)),Number(dayPart.slice(5,7))-1,1):new Date(new Date().getFullYear(),new Date().getMonth(),1)
 const [view,setView]=useState({y:initial.getFullYear(),m:initial.getMonth()})
 function setDay(iso:string){onChange(timePart?iso+'T'+timePart:iso)}
 function shiftMonth(delta:number){
   setView(prev=>{
     const d=new Date(prev.y,prev.m+delta,1)
     return {y:d.getFullYear(),m:d.getMonth()}
   })
 }
 const first=new Date(view.y,view.m,1)
 const lead=(first.getDay()+6)%7 // Monday-first
 const cells=Array.from({length:42},(_,i)=>{
   const d=new Date(view.y,view.m,1-lead+i)
   return {iso:today(d),num:d.getDate(),inMonth:d.getMonth()===view.m}
 })
 const hh=timePart?timePart.slice(0,2):'18'
 const mm=timePart?timePart.slice(3,5):'00'
 const mins=minutesBase.includes(mm)?minutesBase:[...minutesBase,mm].sort()
 return <div className="dp-wrap">
  <div className="dp-quick">
   <button type="button" className={'dp-chip'+(dayPart===todayIso?' active':'')} onClick={()=>{setDay(todayIso);setOpen(false)}}>今天</button>
   <button type="button" className={'dp-chip'+(dayPart===tomorrowIso?' active':'')} onClick={()=>{setDay(tomorrowIso);setOpen(false)}}>明天</button>
   <button type="button" className={'dp-chip'+(dayPart===nextWeekIso?' active':'')} onClick={()=>{setDay(nextWeekIso);setOpen(false)}}>下周</button>
   {value&&<button type="button" className="dp-chip dp-clear" onClick={()=>{onChange(null);setOpen(false)}}>清除</button>}
  </div>
  <div className="dp-row">
   <button type="button" className="dp-date-btn" aria-expanded={open} onClick={()=>{
     if(!open&&dayPart)setView({y:Number(dayPart.slice(0,4)),m:Number(dayPart.slice(5,7))-1})
     setOpen(v=>!v)
   }}>{dayPart?formatDateLabel(dayPart):'选择日期'}</button>
   {timePart
     ?<span className="dp-time">
       <select aria-label="小时" value={hh} onChange={e=>onChange((dayPart||todayIso)+'T'+e.target.value+':'+mm)}>{hours.map(h=><option key={h} value={h}>{h}</option>)}</select>
       <b>:</b>
       <select aria-label="分钟" value={mm} onChange={e=>onChange((dayPart||todayIso)+'T'+hh+':'+e.target.value)}>{mins.map(m=><option key={m} value={m}>{m}</option>)}</select>
       <button type="button" className="smalllink" onClick={()=>onChange(dayPart||todayIso)}>去时间</button>
      </span>
     :<button type="button" className="soft dp-add-time" onClick={()=>onChange((dayPart||todayIso)+'T18:00')}>添加时间</button>}
  </div>
  {open&&<div ref={calRef} className="dp-cal" role="group" aria-label="日期选择器">
   <div className="dp-cal-head">
    <button type="button" className="dp-nav" aria-label="上个月" onClick={()=>shiftMonth(-1)}><ChevronLeft size={18}/></button>
    <strong>{view.y}年 {view.m+1}月</strong>
    <button type="button" className="dp-nav" aria-label="下个月" onClick={()=>shiftMonth(1)}><ChevronRight size={18}/></button>
   </div>
   <div className="dp-week">{['一','二','三','四','五','六','日'].map(w=><span key={w}>{w}</span>)}</div>
   <div className="dp-grid">
    {cells.map(c=><button type="button" key={c.iso}
      className={['dp-day',c.inMonth?'':'out',c.iso===todayIso?'today':'',c.iso===dayPart?'selected':''].join(' ')}
      onClick={()=>{setDay(c.iso);setOpen(false)}}>{c.num}</button>)}
   </div>
  </div>}
 </div>
}
export const todoColors=[
 {id:0,name:'默认',dot:'transparent'},
 {id:1,name:'暖阳',dot:'#f59e0b'},
 {id:2,name:'珊瑚',dot:'#f97316'},
 {id:3,name:'玫果',dot:'#e11d48'},
 {id:4,name:'鸢尾',dot:'#8b5cf6'},
 {id:5,name:'晴空',dot:'#3b82f6'},
 {id:6,name:'薄荷',dot:'#14b8a6'},
 {id:7,name:'森绿',dot:'#22c55e'},
 {id:8,name:'暖砂',dot:'#a8714e'},
 {id:9,name:'石板',dot:'#64748b'}
]
export function Editor({creating=false,item,parent,image,showProgress=true,defaultNoteExpanded=false,submit,close,focusNote=false}:{creating?:boolean,item?:Item,parent:Parent,image?:string;showProgress?:boolean;defaultNoteExpanded?:boolean;submit:(it:Item,image?:string,showProgress?:boolean)=>void;close:()=>void;focusNote?:boolean}){
 const isTodo=parent===TODO_ID
 const [it,edit]=useState(item||make('',parent)),[img,setImg]=useState(image),[open,show]=useState(false),[error,report]=useState('')
 const [progressShown,setProgressShown]=useState(showProgress)
 const [noteExpanded,setNoteExpanded]=useState(defaultNoteExpanded)
 const patch=(a:Partial<Item>)=>edit(v=>({...v,...a}))
 const save=()=>{if(!it.title.trim())return report('请填写名称');submit({...it,title:it.title.trim()},isTodo?undefined:img,!isTodo&&!parent?progressShown:undefined)}
 const dialogTitle=noteExpanded?(it.title.trim()?'备注 · '+it.title.trim():'备注'):!creating?'编辑详情':isTodo?'新建 Todo':parent?'添加子项':'新建项目'
 return <Dialog title={dialogTitle} close={close} className={'editorDialog'+(noteExpanded?' noteExpanded':'')}>
 <div className="editorBody">
  {!noteExpanded&&(isTodo?<>
   <input className="editorTitleInput" autoFocus={!focusNote} placeholder="想记点什么…" maxLength={2048} value={it.title} onChange={e=>patch({title:e.target.value})} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing&&e.nativeEvent.keyCode!==229)save()}}/>
   <div className="caption">卡片颜色</div>
   <div className="todoSwatches" role="group" aria-label="Todo 颜色">
    {todoColors.map(c=><button type="button" key={c.id} aria-label={c.name} aria-pressed={it.color===c.id}
      className={'todoSwatch'+(c.id===0?' none':'')+(it.color===c.id?' active':'')}
      style={c.id>0?{background:c.dot}:undefined}
      onClick={()=>patch({color:c.id})}>{it.color===c.id&&<Check size={14}/>}</button>)}
   </div>
  </>:<>
   <div className="line"><button title="图标与颜色" onClick={()=>show(!open)}><Badge item={it} img={img}/></button>
   <input className="grow" autoFocus={!focusNote} placeholder="名称" maxLength={2048} value={it.title} onChange={e=>patch({title:e.target.value})} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing&&e.nativeEvent.keyCode!==229)save()}}/></div>
   <button className="smalllink" onClick={()=>show(!open)}>图标与颜色 <ChevronRight size={14}/></button>
   {open&&<div className="pickers"><div className="swatches">{colors.map((c,i)=><button key={c} title={'颜色 '+(i+1)} style={{background:c}} onClick={()=>patch({color:i})}>{it.color===i&&<Check size={15}/>}</button>)}</div>
   <div className="symbols">{Object.entries(symbols).map(([s,G])=><button key={s} title={s} className={it.symbol===s?'active':''} onClick={()=>{setImg(undefined);patch({symbol:s,character:null})}}><G size={18}/></button>)}</div>
   <div className="line"><input placeholder="输入文字或表情" className="grow" maxLength={20} value={it.character||''} onChange={e=>{setImg(undefined);patch({character:e.target.value||null,symbol:null})}}/><Files accept="image/*" onPick={f=>picture(f,128).then(v=>{setImg(v);patch({symbol:null,character:null})}).catch(()=>report('图片读取失败'))}><ImagePlus/>选择图片</Files></div></div>}
  </>)}
  <div className="noteHead">
   <span className="caption">备注</span>
   <button type="button" className="noteExpandBtn" aria-pressed={noteExpanded} onClick={()=>setNoteExpanded(v=>!v)}>
    {noteExpanded?<><Minimize2 size={14}/><span>返回详情</span></>:<><Maximize2 size={14}/><span>放大</span></>}
   </button>
  </div>
  <textarea className="editorNoteInput" rows={noteExpanded?12:4} autoFocus={focusNote&&!defaultNoteExpanded} placeholder="添加备注（列表里仅显示角标）" maxLength={65536} value={it.note} onChange={e=>patch({note:e.target.value})} onKeyDown={e=>{if((e.metaKey||e.ctrlKey)&&e.key==='s'){e.preventDefault();save()}}}/>
  {!noteExpanded&&<>
   <div className="caption">截止日期</div>
   <DeadlinePicker value={it.deadline} onChange={deadline=>patch({deadline})}/>
   {!isTodo&&!parent&&<label className="option progressToggle">
    <span>显示进度条</span>
    <input type="checkbox" role="switch" checked={progressShown} onChange={e=>setProgressShown(e.target.checked)}/>
   </label>}
  </>}
  {error&&<p className="error">{error}</p>}
 </div>
 <div className="actions"><button onClick={close}>取消</button><button className="primary" onClick={save}>保存</button></div>
 </Dialog>
}
export function Move({items,item,close,move}:{items:Item[];item:Item;close:()=>void;move:(p:Parent)=>void}){
 const [where,go]=useState<Parent>(null),t=tree(items)
 const depth=t.path(where).length
 const height=Math.max(0,...t.below(item.id,true).map(n=>t.path(n.id).length-t.path(item.id).length))+1
 return <Dialog title="移动到" close={close}><div className="line crumb"><button onClick={()=>go(null)}>我的项目</button>{t.path(where).map(n=><button key={n.id} onClick={()=>go(n.id)}><ChevronRight/>{n.title}</button>)}</div>
 <div className="choices">{where&&<button onClick={()=>go(t.index.get(where)!.parent)}><ChevronLeft/>返回上一级</button>}{t.children(where).filter(n=>n.id!==item.id&&(where!==null||!isTodoBox(n))).map(n=><button key={n.id} onClick={()=>go(n.id)} disabled={depth+height>=10}><FolderOpen/>{n.title}<ChevronRight/></button>)}</div>
 <div className="actions"><button onClick={close}>取消</button>{item.parent!==TODO_ID&&<button className="soft" onClick={()=>move(TODO_ID)}>移入 Todo</button>}<button className="primary" disabled={depth+height>10||where===item.parent} onClick={()=>move(where)}>{where===null&&item.parent===TODO_ID?'转为项目':'移到这里'}</button></div></Dialog>
}
export function AI({items,selected,close,importRows,agent}:{items:Item[];selected:Parent;close:()=>void;importRows:(list:Item[])=>void;agent:ReactNode}){
 const [text,set]=useState(''),[where,go]=useState<Parent>(null),[tab,switchTo]=useState(0),[copied,copy]=useState(false)
 const t=tree(items),p=t.path(selected)
 const [copyFailed,failed]=useState(false)
 const prompt='请把讨论的目标整理成项目、阶段、具体行动三级 Markdown 待办，每行以短横线和空格开头，每深入一层缩进两个空格。行动后用全角竖线「｜」写做法和验收标准。只输出清单。'
 async function copyPrompt(){
  try{await navigator.clipboard.writeText(prompt);copy(true);failed(false)}
  catch{failed(true);copy(false)}
 }
 let list:Item[]=[],error=''
 try{if(text.trim())list=outline(text,where,t.path(where).length)}catch(e){error=(e as Error).message}
 const fragment=tree([...items,...list])
 const example='- 整理家庭相册\n  - 汇总照片\n    - 导入手机照片｜核对导入前后的照片总数\n  - 建立备份\n    - 复制到移动硬盘｜按年份归档'
 return <Dialog title={agent?"AI":"AI 清单导入"} close={close} wide>
 {agent&&<div className="segments"><button className={!tab?'selected':''} onClick={()=>switchTo(0)}>聊天导入</button><button className={tab?'selected':''} onClick={()=>switchTo(1)}>Agent 连接</button></div>}
 {tab?agent:<>{agent?<p>粘贴聊天助手生成的清单，每深入一级缩进两个空格，用「｜」补充做法。</p>:<p>点「复制提示词」，和目标一起发给 AI。复制生成的清单，长按下框粘贴。选好位置，核对预览后点「导入」。</p>}
 <div className="line wrap"><button className="soft" onClick={copyPrompt}><Copy/>{copied?'已复制':'复制提示词'}</button>
 <Files accept=".zhixu,.md,.txt" onPick={async f=>set(await f.text())}><FileUp/>打开清单</Files><button className="smalllink" onClick={()=>set(example)}>使用示例</button></div>
 {copyFailed&&<><small>请长按复制下面的提示词</small><textarea readOnly value={prompt} aria-label="提示词"/></>}
 <textarea rows={agent?6:4} aria-label="粘贴清单" placeholder={agent?example:'- 日本旅行\n  - 预订机票\n    - 比较价格｜留意行李额度'} value={text} onChange={e=>set(e.target.value)}/>
 <select aria-label="导入位置" value={where||''} onChange={e=>go(e.target.value||null)}><option value="">新建顶层项目</option><option value={TODO_ID}>添加到 Todo</option>{(agent?p.filter(n=>!isTodoBox(n)):t.children(null).filter(n=>!isTodoBox(n)&&!n.done&&!n.paused).concat(p.filter(n=>!isTodoBox(n)&&(!!n.parent||n.done||n.paused)))).map(n=><option key={n.id} value={n.id}>添加到 {n.title}</option>)}</select>
 {error&&<p className="error">{error}</p>}
 {!!list.length&&<div className="outline">{list.map(n=><div key={n.id} style={{paddingLeft:14*(fragment.path(n.id).length-t.path(where).length-1)}}><span>{n.done?'✓':'○'} {n.title}</span>{n.note&&<small>{n.note}</small>}</div>)}</div>}
 <div className="actions"><button className="primary" disabled={!list.length||!!error} onClick={()=>importRows(list)}><Sparkles/>导入 {list.length} 项</button></div></>}
 </Dialog>
}

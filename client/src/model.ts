import {checkItems, type SyncItem} from './compat/workspace.ts'
export type Item = SyncItem
export type Parent = string | null
export type Group = '进行中' | '已完成' | '已暂停'
export const TODO_ID='00000000-0000-4000-8000-000000000001'
export const isTodoBox=(t:Pick<Item,'id'|'parent'>)=>t.id===TODO_ID&&t.parent===null
export const makeTodoBox=():Item=>({
  id:TODO_ID,parent:null,title:'Todo',note:'',done:false,paused:false,deadline:null,
  color:0,symbol:null,character:null,rank:0,deleted:null
})
export const groups: Group[]=['进行中','已完成','已暂停']
export const statusOf=(t:Item):Group=>t.done?'已完成':t.paused?'已暂停':'进行中'
export const make=(title:string,parent:Parent=null,attributes:Partial<Item>={}):Item=>({
  id:crypto.randomUUID(),parent,title:title.trim(),note:'',done:false,paused:false,deadline:null,
  color:0,symbol:null,character:null,rank:0,deleted:null,...attributes
})
export function tree(source:Item[]){
  const rows=[...source].sort((a,b)=>a.rank-b.rank)
  const index=new Map(rows.map(t=>[t.id,t]))
  const path=(id:Parent)=>{
    const p:Item[]=[]
    while(id){
      const t=index.get(id)
      if(!t||p.length===10) throw Error('上级不存在或超过十层')
      p.unshift(t)
      id=t.parent
    }
    return p
  }
  const all=new Map<Parent,Item[]>()
  for(const t of rows){
    if(!all.has(t.parent))all.set(t.parent,[])
    all.get(t.parent)!.push(t)
  }
  const active=(id:Parent)=>!id||(index.has(id)&&!path(id).some(t=>t.deleted))
  const children=(id:Parent)=>(all.get(id)||[]).filter(t=>!t.deleted)
  function below(id:Parent,deleted=false):Item[]{
    return (all.get(id)||[]).filter(t=>deleted||!t.deleted).flatMap(t=>[t,...below(t.id,deleted)])
  }
  return {rows,index,path,active,children,below,trash:rows.filter(t=>t.deleted).sort((a,b)=>b.deleted!-a.deleted!)}
}
export type Action =
 | {kind:'create',rows:Item[]}
 | {kind:'edit',id:string,patch:Partial<Pick<Item,'title'|'note'|'color'|'deadline'|'symbol'|'character'>>}
 | {kind:'toggle',id:string,all?:boolean}
 | {kind:'pause'|'remove'|'restore',id:string}
 | {kind:'move',id:string,into:Parent}
 | {kind:'reorder',id:string,anchor:string,after:boolean}
export function change(source:Item[],action:Action){
  const copy=source.map(t=>({...t}))
  const {index,path,active,rows,below}=tree(copy)
  const reopen=(id:Parent)=>path(id).forEach(t=>t.done=false)
  if(action.kind==='create'){
    if(action.rows.some(item=>item.parent===TODO_ID)&&!index.has(TODO_ID)){
      const box={...makeTodoBox(),rank:rows.length}
      rows.push(box);index.set(box.id,box)
    }
    for(const item of action.rows){
      if(!active(item.parent)||index.has(item.id))throw Error('上级已更改，请重试')
      const t={...item,title:item.title.trim(),rank:rows.length}
      rows.push(t);index.set(t.id,t)
      if(!t.done)reopen(t.parent)
    }
  }else{
    if(action.id===TODO_ID)throw Error('Todo 列表不能修改或删除')
    const t=index.get(action.id)
    if(!t||(!active(t.id)&&action.kind!=='restore'))throw Error('该事项已不存在')
    switch(action.kind){
      case 'edit': Object.assign(t,action.patch);t.title=t.title.trim();break
      case 'toggle':
        t.done=!t.done;t.paused=false
        if(!t.done)reopen(t.parent)
        else if(action.all)below(t.id).forEach(c=>c.done=true)
        break
      case 'pause':
        if(t.parent||t.done)throw Error('仅进行中的项目可以暂停')
        t.paused=!t.paused;break
      case 'remove':t.deleted=Date.now();break
      case 'restore':
        if(!t.deleted)throw Error('事项已经恢复')
        if(!active(t.parent))t.parent=null
        t.deleted=null;break
      case 'move':{
        if(action.into===TODO_ID&&!index.has(TODO_ID)){
          const box={...makeTodoBox(),rank:rows.length}
          rows.push(box);index.set(box.id,box)
        }
        if(!active(action.into)||path(action.into).some(n=>n.id===t.id))throw Error('无法移入自身或下级')
        if(action.into===t.parent)return source
        t.parent=action.into
        if(t.parent)t.paused=false
        rows.splice(rows.indexOf(t),1);rows.push(t)
        if(!t.done)reopen(t.parent)
        break
      }
      case 'reorder':{
        const b=index.get(action.anchor)
        if(!b||t.parent!==b.parent||statusOf(t)!==statusOf(b)||!active(b.id))throw Error('请在同一组里排序')
        if(b===t)return source
        const slots=rows.map((r,i)=>r.parent===t.parent&&!r.deleted&&statusOf(r)===statusOf(t)?i:-1).filter(i=>i!==-1)
        const peers=slots.map(i=>rows[i]).filter(r=>r!==t)
        peers.splice(peers.indexOf(b)+(action.after?1:0),0,t)
        slots.forEach((slot,i)=>rows[slot]=peers[i]);break
      }
    }
  }
  rows.forEach((t,i)=>t.rank=i)
  checkItems(rows)
  return rows
}
export function outline(text:string,into:Parent,depth:number) {
  if(new TextEncoder().encode(text).length>262144)throw Error('清单超过 256 KB')
  const out:Item[]=[],stack:string[]=[],indent:number[]=[]
  let heading=0,base=-1,previous:string[]=[]
  text.replace(/\t/g,'    ').split(/\r?\n/).forEach((line,i)=>{
    const raw=line.trim()
    if(!raw||/^(```|~~~)/.test(raw))return
    const fail=(reason:string)=>{throw Error('第 '+(i+1)+' 行，'+reason)}
    if(/^(备注[：:]|做法：|说明：|操作：|>\s)/.test(raw)){
      if(!out.length)fail('请先填写任务')
      const last=out.at(-1)!
      last.note=(last.note+'\n'+raw.replace(/^(备注[：:]|做法：|说明：|操作：|>\s)/,'')).trim()
      return
    }
    const m=raw.match(/^(?:(#{1,10})\s+|[-*+•]\s+|(\d+(?:\.\d+)*)(?:[.)、）:：]\s*|\s+))/)
    if(!m&&!/^\[[ xX-]\]\s/.test(raw))fail('请用短横线或序号开头')
    let level=1
    if(m?.[1]){
      if(base<0)base=m[1].length-1
      level=heading=m[1].length-base
      indent.length=0;previous=[]
    }else if(m?.[2]?.includes('.')){
      const parts=m[2].split('.')
      if(parts.slice(0,-1).some((p,i)=>previous[i]!==p))fail('多级编号缺少对应上级')
      level=heading+parts.length;previous=parts
    }else{
      const pos=line.search(/\S/)
      if(!indent.length||pos>indent.at(-1)!)indent.push(pos)
      else{
        while(indent.length&&indent.at(-1)!>pos)indent.pop()
        if(indent.at(-1)!==pos)fail('缩进未对齐')
      }
      level=heading+indent.length;previous=m?.[2]?[m[2]]:[]
    }
    if(level<=0||level>stack.length+1||level+depth>10)fail('层级跳跃或超过十层')
    const rest=raw.slice(m?.[0].length??0).trim()
    const [name,...desc]=rest.replace(/^\[[ xX-]\]\s*/,'').split(/[｜|]/)
    const title=name.trim().replace(/^\*\*(.*)\*\*$/,'$1')
    if(!title||out.length>=500)fail('标题为空或超出 500 项')
    const t=make(title,level===1?into:stack[level-2],{note:desc.join('｜').trim(),done:/^\[x\]/i.test(rest)})
    stack.length=level-1;stack.push(t.id);out.push(t)
  })
  if(!out.length)throw Error('请粘贴分层清单')
  return out
}
export const today=(d=new Date())=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
export function deadline(value:string,now=new Date()){
  const date=today(now),day=value.slice(0,10)
  const stamp=date+'T'+now.toTimeString().slice(0,5)
  const late=value.length===10?value<date:value<stamp
  const tomorrow=new Date(now);tomorrow.setDate(now.getDate()+1)
  const text=day===date?'今天':day===today(tomorrow)?'明天':(day.slice(0,4)===date.slice(0,4)?'':day.slice(0,4)+'年')+Number(day.slice(5,7))+'月'+Number(day.slice(-2))+'日'
  return {late,label:(late?'已逾期 · ':'')+text+(value.length>10?' '+value.slice(11):'')}
}
export function sample(){
  const out:Item[]=[]
  const add=(title:string,p?:Item,attr:Partial<Item>={})=>{
    const t=make(title,p?.id??null,{rank:out.length,...attr});out.push(t);return t
  }
  const a=add('海岸摄影展',undefined,{symbol:'camera',color:0})
  const b=add('外景拍摄',a)
  add('挑选底片',a);add('设计邀请函',a);add('预订展厅',a,{done:true})
  const c=add('器材清单',b)
  add('确认日出时间',b);add('勘察灯塔机位',b);add('记录海浪声',b);add('规划海岸路线',b,{done:true})
  add('带上广角镜头',c,{note:'日出前到达灯塔，拍下第一束光。'})
  add('装好三脚架',c);add('清洁滤镜',c);add('给备用电池充电',c,{deadline:today()});add('备份存储卡',c,{done:true})
  const d=add('设计工作室',undefined,{symbol:'brush',color:4})
  add('整理色彩样本',d);add('更新作品集',d);add('印刷打样',d,{done:true})
  const e=add('周末徒步',undefined,{symbol:'mountain',color:2})
  add('确认山顶路线',e);add('备好饮用水',e,{done:true});add('检查登山鞋',e)
  const f=add('黑胶收藏',undefined,{symbol:'music',color:1})
  add('整理爵士唱片',f);add('更换唱针',f,{done:true})
  return out
}

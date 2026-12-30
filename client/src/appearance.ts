import {root,toMac,type Migration,type LocalFields,type SyncItem} from './compat/workspace.ts'
import {tree,groups} from './model.ts'
export type Settings={
  theme:number;image:string;blur:number;opacity:number;top:boolean;limit:number;widths:Record<string,number>;
  heights:Record<string,number>;hideDone:boolean;hideProgress:Record<string,boolean>;selected:string|null;tab:number;dark:boolean;seen:boolean
}
export const defaults:Settings={theme:0,image:'',blur:0,opacity:1,top:false,limit:4,widths:{},heights:{},hideDone:false,hideProgress:{},selected:null,tab:0,dark:false,seen:false}
type Obj=Record<string,unknown>
const obj=(v:unknown):Obj=>v&&typeof v==='object'&&!Array.isArray(v)?v as Obj:{}
const clamp=(v:unknown,lo:number,hi:number,fallback:number)=>typeof v==='number'&&Number.isFinite(v)?Math.min(hi,Math.max(lo,v)):fallback
const upper=(id:string|null)=>!id||id==='root'?root:id.toUpperCase()
const sizes=(map:Settings['widths'])=>Object.entries(map).filter(([,v])=>v>0).flatMap(([id,v])=>[upper(id),v])
const backdrop=(p:Settings)=>({theme:p.theme,blur:p.blur,...(p.image?{image:p.image}:{})})

export function withAppearance(items:SyncItem[],local:LocalFields,p:Settings,windows:Map<string,Settings>){
  const t=tree(items)
  const flags=(map:Settings['hideProgress'])=>Object.entries(map).filter(([id,hidden])=>hidden&&t.active(id)&&id!=='root').map(([id])=>upper(id))
  const pins=Array.from(windows).filter(([id])=>id==='root'||t.active(id)).map(([id,q])=>({
    id:upper(id),floats:q.top,opacity:q.opacity,backdrop:backdrop(q),nextDark:q.dark,
    nextHeights:sizes(q.heights),nextHideDone:q.hideDone,
    ...(flags(q.hideProgress).length?{nextHideProgress:flags(q.hideProgress)}:{})
  }))
  // Construct from a whitelist. Connection secrets and agent receipts never enter exports.
  const hiddenProgress=flags(p.hideProgress)
  const preferences={
    selected:upper(t.active(p.selected)?p.selected:null),rootSection:groups[p.tab],pins,hideDone:p.hideDone,
    ...(hiddenProgress.length?{nextHideProgress:hiddenProgress}:{}),
    mainFloats:p.top,columnLimit:p.limit,opacity:p.opacity,nextDark:p.dark,backdrop:backdrop(p),
    columnWidths:sizes(p.widths),rowHeights:sizes(p.heights)
  }
  return toMac(items,{...local,preferences})
}
export function decodeAppearance(m:Migration){
  const t=tree(m.items),v=m.local.preferences
  const lower=(raw:unknown)=>{
    if(typeof raw!=='string')return null
    const id=raw.toLowerCase()
    return id===root?'root':t.active(id)&&t.index.has(id)?id:null
  }
  const readSizes=(raw:unknown,lo:number,hi:number)=>{
    const result:Record<string,number>={}
    if(Array.isArray(raw))for(let i=0;i+1<raw.length;i+=2){
      const id=lower(raw[i])
      if(id&&typeof raw[i+1]==='number')result[id]=clamp(raw[i+1],lo,hi,lo)
    }
    return result
  }
  const readFlags=(raw:unknown)=>{
    const result:Record<string,boolean>={}
    if(Array.isArray(raw))for(const entry of raw){
      const id=lower(entry)
      if(id&&id!=='root')result[id]=true
    }
    return result
  }
  const style=(s:Obj):Settings=>{
    const b=obj(s.backdrop)
    const image=typeof b.image==='string'&&b.image.length<=12000000&&/^[A-Za-z0-9+/]*={0,2}$/.test(b.image)?b.image:''
    return {...defaults,image,theme:Math.floor(clamp(b.theme,0,4,0)),blur:clamp(b.blur,0,16,image?4:0),
      opacity:clamp(s.opacity,0,1,1),dark:s.nextDark===true,seen:true}
  }
  const selected=lower(v.selected)
  const prefs:Settings={...style(v),top:v.mainFloats===true,hideDone:v.hideDone===true,
    hideProgress:readFlags(v.nextHideProgress),
    limit:Math.floor(clamp(v.columnLimit,1,6,4)),widths:readSizes(v.columnWidths,176,800),
    heights:readSizes(v.rowHeights,36,520),selected:selected==='root'?null:selected,
    tab:Math.max(0,groups.findIndex(g=>g===v.rootSection))}
  const windows=new Map<string,Settings>()
  if(Array.isArray(v.pins))for(const entry of v.pins){
    const s=obj(entry),id=lower(s.id)
    if(id)windows.set(id,{...style(s),top:s.floats===true,heights:readSizes(s.nextHeights,36,520),hideDone:s.nextHideDone===true,hideProgress:readFlags(s.nextHideProgress)})
  }
  return {prefs,windows}
}

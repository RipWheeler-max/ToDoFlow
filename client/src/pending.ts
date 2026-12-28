import {changeBody,checkItems,type SyncItem as Item} from './compat/workspace.ts'

export type Draft={base:number;items:Item[];op:string;ancestor?:Item[];queued?:boolean}

export function payload(items:Item[],base:number,op:string,ancestor?:Item[]){
 const full=changeBody(items,base,op)
 if(!ancestor)return full
 const original=new Map(ancestor.map(t=>[t.id,JSON.stringify(t)]))
 const changes=items.filter(t=>original.get(t.id)!==JSON.stringify(t))
 const ids=new Set(items.map(t=>t.id))
 if(!changes.length||!ancestor.every(t=>ids.has(t.id)))return full
 const delta=JSON.stringify({base,op,changes})
 return delta.length<full.length?delta:full
}

export function extend(draft:Draft,items:Item[]):Draft{
 // Always keep the last acknowledged ancestor. A timeout may have committed
 // the previous payload, so changed contents must have a new operation ID.
 if(!draft.queued||!draft.ancestor)throw Error('请先处理未保存的修改')
 const op=crypto.randomUUID()
 changeBody(items,draft.base,op)
 return {base:draft.base,ancestor:draft.ancestor,op,items,queued:true}
}

export function temporary(e:unknown){
 const message=e instanceof Error?e.message:String(e)
 return /无法连接(同步服务|云清单)|连接超时|同步超时|同步服务暂时不可用|^无法同步，服务状态 (408|429|5\d\d)$/.test(message)
}

export function reviewDraft(draft:Draft,remote:Item[]){
 if(!draft.ancestor||!remote.length)throw Error('云清单为空或没有可用的共同版本，请先导出草稿。')
 const original=checkItems(draft.ancestor),local=checkItems(draft.items),cloud=checkItems(remote)
 for(const id of original.keys()){
   if(!cloud.has(id)||!local.has(id))throw Error('清单已重建，请先导出草稿。')
 }
 const changes=draft.items.filter(t=>{
   const prior=original.get(t.id)
   return !prior||(Object.keys(prior) as (keyof Item)[]).some(k=>prior[k]!==t[k])
 })
 return {changes,cloud}
}

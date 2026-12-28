import {checkItems,type SyncItem} from './compat/workspace.ts'

export type Conflict={local:SyncItem,cloud:SyncItem}
export type Select=(pair:Conflict)=>Promise<'local'|'cloud'|'cancel'>

// IDs carry identity across backup restores. Equal titles are not proof of identity.
// Independent sort operations alone keep the server order.
export async function mergeFirst(local:SyncItem[],cloud:SyncItem[],select:Select){
  checkItems(local)
  const merged=checkItems(cloud)
  const added:SyncItem[]=[]
  let changed=false
  for(const item of local){
    const remote=merged.get(item.id)
    if(remote){
      const fields=Object.keys(item) as (keyof SyncItem)[]
      if(fields.every(k=>k==='rank'||item[k]===remote[k]))continue
      const choice=await select({local:item,cloud:remote})
      if(choice==='cancel')throw Error('已取消合并，云端未更改')
      if(choice==='cloud')continue
    }else added.push(item)
    merged.set(item.id,item)
    changed=true
  }
  if(!changed)return {items:cloud.slice(),changed}
  // Both devices start at rank zero. Keep the cloud order for shared IDs,
  // then append new rows in their local order without changing either input.
  const byRank=(a:SyncItem,b:SyncItem)=>a.rank-b.rank
  const items=[...cloud.slice().sort(byRank),...added.sort(byRank)]
    .map(({id},rank)=>({...merged.get(id)!,rank}))
  checkItems(items)
  return {items,changed}
}

export function firstPolicy(owner:string,workspace:string,completed:boolean,emptyAfterClear:boolean){
 if(owner&&owner!==workspace)return 'other'
 if(completed||emptyAfterClear)return 'skip'
 return 'merge'
}

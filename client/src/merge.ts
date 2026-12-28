import {checkItems,type SyncItem as Item} from './compat/workspace.ts'

// Keep structural edits explicit. Only independent edits and append-only additions
// can be rebased without guessing about hidden children or sibling order.
const same = (a:Item,b:Item)=> (Object.keys(a) as (keyof Item)[]).every(k=>a[k]===b[k])
export function combine(base:Item[],mine:Item[],theirs:Item[]):Item[]|null {
  const old=checkItems(base),local=checkItems(mine),remote=checkItems(theirs)
  // A pre-0.4.3 import may have tied ranks. The next edit renumbers every
  // row in stable display order. Compare those positions on all three sides
  // so a real move still fails the rank check. Dense ranks end this branch.
  if(new Set(base.map(t=>t.rank)).size!==base.length){
    const ordered=(rows:Item[])=>rows.slice().sort((a,b)=>a.rank-b.rank).map((row,rank)=>({...row,rank}))
    const right=ordered(theirs)
    const result=combine(ordered(base),ordered(mine),right)
    return result===right?theirs:result
  }
  const changed=(version:Map<string,Item>)=>{
    const ids=new Set<string>()
    for(const [id,t] of old){
      const n=version.get(id)
      if(!n||n.parent!==t.parent||n.rank!==t.rank||n.deleted!==t.deleted)return null
      if(!same(n,t))ids.add(id)
    }
    for(const [id,t] of version)if(!old.has(id)){
      if(t.deleted!==null||t.rank<base.length)return null
      ids.add(id)
    }
    return ids
  }
  const left=changed(local),right=changed(remote)
  if(!left||!right)return null
  const pending=new Set<string>()
  for(const id of left){
    if(right.has(id)){
      if(!same(local.get(id)!,remote.get(id)!))return null
    }else pending.add(id)
  }
  function covered(id:string,items:Map<string,Item>,other:Set<string>){
    for(let at=items.get(id)?.parent;at;at=items.get(at)?.parent)if(other.has(at))return true
    return false
  }
  for(const id of pending)if(covered(id,local,right))return null
  for(const id of right)if(covered(id,remote,pending))return null
  if(!pending.size)return theirs
  const result=theirs.map(t=>pending.has(t.id)?local.get(t.id)!:t)
  let rank=theirs.reduce((r,t)=>Math.max(r,t.rank),-1)
  for(const t of mine.filter(t=>!remote.has(t.id)).sort((a,b)=>a.rank-b.rank)){
    result.push({...t,rank:++rank})
  }
  checkItems(result)
  return result
}

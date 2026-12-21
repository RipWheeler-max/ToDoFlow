import type {SyncItem} from './compat/workspace.ts'
type Row={revision:number;op:string;items:SyncItem[]}
let pending:Promise<IDBDatabase>|undefined
function database(){
  if(!pending)pending=new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('ToDoFlow-Next-portable-v1',1)
    request.onupgradeneeded=()=>{request.result.createObjectStore('data')}
    request.onsuccess=()=>resolve(request.result)
    request.onerror=()=>reject(Error('浏览器未允许本地存储。请用普通窗口打开文件。'))
  })
  return pending
}
async function access<T,R>(key:string,write:boolean,run:(current:T|undefined,store:IDBObjectStore)=>R){
  const db=await database()
  return new Promise<R>((resolve,reject)=>{
    const tx=db.transaction('data',write?'readwrite':'readonly')
    const store=tx.objectStore('data')
    const request=store.get(key)
    let result:R
    request.onsuccess=()=>{
      try{result=run(request.result,store)}
      catch(error){reject(error);tx.abort()}
    }
    tx.oncomplete=()=>resolve(result)
    tx.onabort=()=>reject(tx.error??Error('本机保存中断，请先导出备份'))
  })
}
export function offlineSetting(key:string,value?:unknown){
  return access<string,string|null>('setting:'+key,value!==undefined,(old,store)=>{
    if(key==='first-sync-owner'&&old!==undefined)return old
    if(value!==undefined){const next=JSON.stringify(value);store.put(next,'setting:'+key);return next}
    return old??null
  })
}
export function offlineRead(known:number){
  return access<Row,Row|null>('current',false,row=>{
    if(!row)return {revision:0,op:'',items:[]}
    return row.revision===known?null:row
  })
}
export function offlineSave(items:SyncItem[],base:number,op:string){
  return access<Row,number>('current',true,(current,store)=>{
    if(current?.op===op&&current.revision===base+1&&JSON.stringify(items)===JSON.stringify(current.items))return current.revision
    if((current?.revision??0)!==base||current?.op===op)throw Error('stale')
    if(current)store.put(current,'recovery')
    store.put({revision:base+1,op,items},'current')
    return base+1
  })
}

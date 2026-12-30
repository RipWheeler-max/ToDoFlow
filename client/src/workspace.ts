import {focusRefresh,backgroundDelay} from './windowRefresh.ts'
import {refreshDelay} from './devices.ts'
import {useEffect,useRef,useState} from 'react'
import {checkItems,type LocalFields} from './compat/workspace.ts'
import {change,sample,type Item,type Action} from './model.ts'
import * as io from './io.ts'
import {defaults,decodeAppearance,withAppearance,type Settings} from './appearance.ts'
import type {Migration} from './compat/workspace.ts'
import {SignedOut} from './accounts.ts'
import {combine} from './merge.ts'
import {extend,temporary,reviewDraft,type Draft} from './pending.ts'
import {changeBody} from './compat/workspace.ts'
import type {Select} from './firstSync.ts'
export function useWorkspace(){
  const [ready,setReady]=useState(false),[busy,setBusy]=useState(false),[message,tell]=useState('')
  const [snap,publish]=useState<io.Snap>({revision:-1,items:[]})
  const [error,problem]=useState(''),[draft,setDraft]=useState<Draft|null>(null)
  const stored=useRef<Draft|null>(null),attempt=useRef(0)
  function remember(value:Draft|null){
    stored.current=value;setDraft(value)
    if(!value?.queued)attempt.current=0
  }
  const [prefs,setPrefs]=useState(defaults),prefRef=useRef(prefs)
  const [local,setLocal]=useState<LocalFields>({preferences:{},images:{},trash:{}})
  const [pins,setPins]=useState<string[]>([]),pinRef=useRef<string[]>([])
  const current=useRef(snap),writing=useRef(false),space=useRef(''),loaded=useRef(false)
  const undo=useRef<Item[][]>([]),redo=useRef<Item[][]>([])
  const key=(name:string)=>space.current+name+'-'+io.profile
  const warn=(e:unknown)=>tell(e instanceof Error?e.message:String(e))
  function update(patch:Partial<Settings>){
    const next={...prefRef.current,...patch}
    prefRef.current=next;setPrefs(next)
    io.setting(key('prefs'),next).catch(warn)
  }
  function extras(next:LocalFields){
    setLocal(next);io.setting(space.current+'extras',next).catch(warn)
  }
  function pinList(ids:string[]){
    pinRef.current=ids;setPins(ids)
    io.setting(space.current+'pins',ids).catch(warn)
  }
  async function backup(items=current.current.items){
    const windows=new Map<string,Settings>()
    const ids=io.native?await io.load<string[]>(space.current+'pins',[]):pinRef.current
    for(const id of ids)windows.set(id,await io.load(space.current+'prefs-pin-'+id,defaults))
    const main=io.profile==='main'?prefRef.current:await io.load(space.current+'prefs-main',defaults)
    return io.backup(withAppearance(items,local,main,windows))
  }
  async function restore(stage:Migration,items:Item[],layout:boolean){
    const {windows,prefs}=decodeAppearance(stage)
    if(!await write(items,'normal',undefined,false))return false
    // Explicit restore replaces the current local assets, never the credentials.
    const next={...stage.local,preferences:{}}
    await io.setting(space.current+'extras',next)
    setLocal(next)
    if(layout){
      update(prefs)
      if(io.isDesktop)await io.panel('top',String(prefs.top))
      if(io.isDesktop&&io.profile==='main'){
        const previous=pinRef.current
        for(const [id,appearance] of windows)await io.setting(space.current+'prefs-pin-'+id,appearance)
        for(const id of previous)if(!windows.has(id))await io.panel('unpin',id)
        pinList([...windows.keys()])
        for(const [id] of windows){
          const row=stage.items.find(t=>t.id===id)
          await io.panel('pin',id,row?.title||'我的项目')
        }
      }
    }else update({selected:null,tab:0})
    return true
  }
  function togglePin(id:string,title:string){
    if(pinRef.current.includes(id)){
      pinList(pinRef.current.filter(i=>i!==id))
      io.panel('unpin',id).catch(warn)
    }else{
      io.panel('pin',id,title).then(()=>pinList([...new Set([...pinRef.current,id])])).catch(warn)
    }
  }
  function accept(value:io.Snap,persist=true){
    current.current=value;publish(value);problem('')
    if(persist&&space.current&&!stored.current?.queued&&value.revision>=0){
      void io.writeCache(space.current,value)
    }
  }
  async function refresh(){
    if(!loaded.current||writing.current||stored.current?.queued)return
    if(!io.native){
      const closed=io.closedPopups()
      if(closed.length)pinList(pinRef.current.filter(id=>!closed.includes(id)))
    }
    const base=current.current.revision
    try{
      const value=await io.read(base)
      if(writing.current||stored.current?.queued||base!==current.current.revision)return
      if(value&&value.revision<base)throw Error('服务版本回退，请导出当前备份后重新连接')
      if(value&&value.revision>base){
        undo.current=[];redo.current=[]
        accept(value)
        setLocal(await io.load(space.current+'extras',{preferences:{},images:{},trash:{}}))
      }else if(!stored.current)problem('')
    }catch(e){
      if(e instanceof SignedOut&&!writing.current){loaded.current=false;setReady(false);await io.signOut(false,e.message);return}
      problem(String(e).replace(/^Error: /,''))
    }
  }
  useEffect(()=>{
    let alive=true
    async function init(){
      await io.session()
      const remote=!!io.cloud||io.usingCloud()
      const knownSpace=remote?await io.cachedScope():''
      const cached=knownSpace?await io.readCache(knownSpace):null
      let state:io.Snap|null=cached
      const fromCache=!!cached
      if(!state)state=await io.read(-1)
      if(!state||!alive)return
      space.current=fromCache?knownSpace:io.scope()
      const [prefs,extra,list,d]=await Promise.all([io.load(key('prefs'),defaults),
        io.load<LocalFields>(space.current+'extras',{preferences:{},images:{},trash:{}}),
        io.load<string[]>(space.current+'pins',[]),io.load<Draft|null>(key('draft'),null)])
      if(!io.native && !io.androidApp && !io.cloud && !state.revision && io.profile==='main' && !io.connection[1]){
        const items=sample()
        try{state={items,revision:await io.save(items,0,crypto.randomUUID())}}
        catch(e){if(!String(e).includes('stale'))throw e;state=(await io.read(-1))!}
      }
      if(!alive)return
      if(d?.queued&&d.ancestor){
        checkItems(d.items)
        state={revision:d.base,items:d.items}
      }
      const first=state.items.find(t=>t.title==='器材清单'&&!t.deleted)
      prefRef.current={...defaults,...prefs,hideProgress:prefs.hideProgress||{},selected:prefs.seen?prefs.selected:io.isPhone?null:first?.id??null,seen:true}
      setPrefs(prefRef.current);setLocal(extra);remember(d)
      pinRef.current=io.native?list:[];setPins(pinRef.current);accept(state,!fromCache&&!d?.queued)
      loaded.current=true;setReady(true)
      try{
        const notice=sessionStorage.getItem('tf.signedOutReason')
        if(notice){sessionStorage.removeItem('tf.signedOutReason');tell(notice)}
      }catch{}
      if(io.isDesktop){
        if(io.pin&&!list.includes(io.pin)){
          // The pin may still be opening in its source window.
          setTimeout(async()=>{if(!(await io.load<string[]>(space.current+'pins',[])).includes(io.pin))io.panel('close')},800)
        }
        io.panel('top',String(prefs.top)).catch(warn)
        if(io.native&&io.profile==='main')list.forEach(id=>{const item=state!.items.find(t=>t.id===id&&!t.deleted)
          if(item||id==='root')io.panel('pin',id,item?.title||'我的项目').catch(warn)})
      }
      return fromCache
    }
    init().then(fromCache=>{
      // Sync silently in the background after opening instantly from local cache.
      if(fromCache&&alive)void tick()
    }).catch(async e=>{
      if(!alive)return
      if(e instanceof SignedOut){await io.signOut(false,e.message);return}
      problem(String(e).replace(/^Error: /,''))
    })
    // Native change notifications stay immediate. Poll only as a fallback
    // for edits made by other processes that do not emit window events.
    let timer:number|undefined,pulling=false,active=Date.now(),checked=Date.now()
    const remote=()=>!!io.cloud||io.usingCloud()
    let changedAgain=false
    const tick=async()=>{
      if(!alive||pulling||!loaded.current||document.hidden)return
      pulling=true
      const rev=current.current.revision
      try{await refresh()}finally{
        if(rev!==current.current.revision)active=Date.now()
        checked=Date.now();pulling=false
        if(changedAgain){changedAgain=false;void tick()}
      }
    }
    const schedule=()=>{
      if(!alive)return
      clearTimeout(timer)
      timer=window.setTimeout(()=>{void tick().finally(schedule)},remote()?refreshDelay(Date.now()-active):backgroundDelay(io.native,document.hasFocus?.()??true))
    }
    timer=window.setTimeout(schedule,1000)
    const wake=focusRefresh(tick,()=>alive&&loaded.current&&!document.hidden,()=>Date.now()-checked)
    const resume=()=>{
      wake.resume()
      if(document.hidden)return
      active=Date.now()
      schedule()
    }
    const changed=()=>{
      wake.cancel()
      if(pulling){changedAgain=true;return}
      void tick()
    }
    const interact=()=>{
      const now=Date.now()
      const waking=remote()&&now-active>60000
      active=now
      if(waking){if(now-checked>=10000)void tick();schedule()}
    }
    document.addEventListener('visibilitychange',resume)
    window.addEventListener('pointerdown',interact)
    window.addEventListener('keydown',interact)
    const syncPins=async()=>{
      const next=await io.load<string[]>(space.current+'pins',[])
      pinRef.current=next;setPins(next)
    }
    const subscriptions=[io.on('settings-changed',k=>{
      if(k===space.current+'pins')syncPins().catch(warn)
      if(k===space.current+'extras')io.load<LocalFields>(k,{preferences:{},images:{},trash:{}}).then(setLocal).catch(warn)
      if(io.pin&&k===key('prefs'))io.load(k,defaults).then(v=>{
        const next={...defaults,...v,hideProgress:v.hideProgress||{}}
        prefRef.current=next;setPrefs(next);io.panel('top',String(next.top)).catch(warn)
      }).catch(warn)
    }),io.on('changed',changed),io.on('connection',()=>location.reload()),
      io.on('unpinned',id=>{if(io.profile==='main')pinList(pinRef.current.filter(t=>t!==id))})]
    window.addEventListener('focus',resume)
    return ()=>{
      alive=false;wake.stop();clearTimeout(timer);subscriptions.forEach(p=>p.then(f=>f()))
      window.removeEventListener('focus',resume)
      document.removeEventListener('visibilitychange',resume)
      window.removeEventListener('pointerdown',interact)
      window.removeEventListener('keydown',interact)
    }
  },[])
  useEffect(()=>{if(!message)return;const tid=setTimeout(()=>tell(''),3300);return()=>clearTimeout(tid)},[message])
  // Retry a durable, account-scoped outbox only. Conflicts and rejected
  // records are never retried in the background.
  useEffect(()=>{
    if(!ready||!draft?.queued)return
    let timer:number
    function retry(){
      if(document.hidden||writing.current||navigator.onLine===false){schedule();return}
      const d=stored.current
      if(d?.queued){attempt.current++;void write(d.items,'normal',d)}
    }
    function schedule(){
      clearTimeout(timer)
      timer=window.setTimeout(retry,Math.min(120,10*2**Math.min(attempt.current,4))*1000)
    }
    const resume=()=>{if(!document.hidden){clearTimeout(timer);retry()}}
    schedule()
    window.addEventListener('online',resume)
    document.addEventListener('visibilitychange',resume)
    return ()=>{clearTimeout(timer);window.removeEventListener('online',resume);document.removeEventListener('visibilitychange',resume)}
  },[ready,draft])
  async function write(items:Item[],mode:'undo'|'redo'|'normal'='normal',retry?:Draft,rebase=true){
    if(writing.current||!loaded.current){tell('正在保存，请稍后重试');return false}
    const previous=stored.current
    if(previous&&!retry&&(!previous.queued||mode!=='normal'||!rebase)){tell('请先处理待同步的修改');return false}
    if(retry&&retry!==previous)return false
    let before=current.current
    let outgoing:Draft=retry||{base:before.revision,items,op:crypto.randomUUID(),
      ancestor:mode==='normal'&&rebase?before.items:undefined}
    writing.current=true;setBusy(true)
    let durable=false
    try{
      checkItems(items)
      if(previous?.queued&&!retry)outgoing=extend(previous,items)
      if(io.usingCloud()||io.emailWeb)changeBody(items,outgoing.base,outgoing.op)
      await io.setting(key('draft'),outgoing)
      durable=true
      let revision:number
      let priorMatches=false
      try{
        if((io.usingCloud()||io.emailWeb)&&navigator.onLine===false)throw Error('无法连接云清单')
        revision=await io.save(items,outgoing.base,outgoing.op,outgoing.ancestor)
        priorMatches=!!retry&&revision===before.revision
      }catch(e){
        if(!String(e).includes('stale')||!outgoing.ancestor)throw e
        const remote=await io.read(-1)
        if(!remote||remote.revision<=outgoing.base||!remote.items.length)throw e
        const merged=combine(outgoing.ancestor,items,remote.items)
        if(!merged)throw e
        undo.current=[];redo.current=[]
        before=remote;items=merged
        priorMatches=merged===remote.items
        if(priorMatches) revision=remote.revision
        else{
          outgoing={items,base:remote.revision,ancestor:remote.items,op:crypto.randomUUID()}
          durable=false
          await io.setting(key('draft'),outgoing)
          durable=true
          revision=await io.save(items,outgoing.base,outgoing.op,outgoing.ancestor)
          tell('已合并另一端的修改')
        }
      }
      if(priorMatches||retry){undo.current=[];redo.current=[]}
      else if(mode==='undo'){undo.current.pop();redo.current.push(before.items)}
      else{if(mode==='redo')redo.current.pop();else redo.current=[]
        undo.current=[...undo.current.slice(-49),before.items]}
      remember(null)
      accept({revision,items})
      await io.setting(key('draft'),null).catch(warn)
      return true
    }catch(e){
      if(!durable){if(previous?.queued)remember({...previous});warn('未能保存此次修改。'+String(e));return false}
      const queued=!!outgoing.ancestor&&(io.usingCloud()||io.emailWeb)&&temporary(e)
      const next={...outgoing,queued}
      remember(next)
      await io.setting(key('draft'),next).catch(warn)
      if(queued){
        accept({revision:outgoing.base,items:outgoing.items})
        undo.current=[];redo.current=[]
        return !retry
      }
      if(e instanceof SignedOut){loaded.current=false;setReady(false);await io.signOut(false,e.message);return false}
      publish(current.current)
      problem(String(e).includes('stale')?'另一端刚刚修改过清单，已保留你的草稿。':String(e))
      return false
    }finally{writing.current=false;setBusy(false)}
  }
  async function apply(action:Action){
    try{
      const next=change(current.current.items,action)
      if((action.kind==='reorder'||action.kind==='create'||action.kind==='edit')&&!stored.current&&!writing.current&&loaded.current){
        // Optimistically render immediately so confirming a Todo or drop never freezes waiting on the network.
        publish({revision:current.current.revision,items:next})
      }
      return await write(next)
    }catch(e){warn(e);return false}
  }
  async function history(forward=false){
    const next=(forward?redo:undo).current.at(-1)
    if(!next){tell(forward?'没有可重做的操作':'没有可撤销的操作');return}
    const ids=new Set(next.map(t=>t.id))
    const missing=current.current.items.filter(t=>!ids.has(t.id))
    const added=missing.map(t=>({...t,deleted:!t.parent||ids.has(t.parent)?Date.now():t.deleted}))
    const list=io.localOnly()?next:[...next,...added]
    if(await write(list,forward?'redo':'undo'))tell(forward?'已重做':'已撤销')
  }
  async function clearDraft(){
    if(writing.current)return false
    writing.current=true;setBusy(true)
    try{
      const fresh=await io.read(-1)
      if(!fresh)throw Error('暂时无法读取清单，请稍后再试')
      await io.setting(key('draft'),null)
      remember(null);undo.current=[];redo.current=[];accept(fresh)
      return true
    }catch(e){warn(e);return false}finally{writing.current=false;setBusy(false)}
  }
  async function resolveDraft(select:Select){
    const d=stored.current
    if(!d||d.queued||!d.ancestor||writing.current)return false
    writing.current=true;setBusy(true)
    try{
      const remote=await io.read(-1)
      if(!remote||remote.revision<=d.base)throw Error('请先重试保存')
      const {changes,cloud}=reviewDraft(d,remote.items)
      for(const local of changes){
        const row=cloud.get(local.id)
        if(row){
          const choice=await select({local,cloud:row})
          if(choice==='cancel')return false
          if(choice==='cloud')continue
        }
        cloud.set(local.id,local)
      }
      const items=[...cloud.values()]
      const op=crypto.randomUUID()
      checkItems(items)
      const revision=JSON.stringify(items)!==JSON.stringify(remote.items)
        ?await io.save(items,remote.revision,op,remote.items):remote.revision
      await io.setting(key('draft'),null)
      remember(null);undo.current=[];redo.current=[];accept({items,revision})
      return true
    }catch(e){warn(String(e).includes('stale')?'云端又有修改，请重新核对。':e);return false}
    finally{writing.current=false;setBusy(false)}
  }
  return {backup,restore,ready,busy,message,tell,snap,error,draft,prefs,local,pins,update,extras,togglePin,apply,history,write,refresh,clearDraft,resolveDraft,warn}
}

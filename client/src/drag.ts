import type {PointerEvent as ReactPointerEvent} from 'react'
import type {Action} from './model.ts'

export function track(e:ReactPointerEvent,move:(dx:number,dy:number)=>void,finish:()=>void=()=>{}){
  e.preventDefault();e.stopPropagation()
  const onMove=(p:PointerEvent)=>move(p.clientX-e.clientX,p.clientY-e.clientY)
  const stop=()=>{window.removeEventListener('pointermove',onMove);window.removeEventListener('pointerup',stop);window.removeEventListener('pointercancel',stop);finish()}
  window.addEventListener('pointermove',onMove);window.addEventListener('pointerup',stop);window.addEventListener('pointercancel',stop)
}
export function dragCard(e:ReactPointerEvent,id:string,apply:(a:Action)=>unknown){
  if(e.button!==0)return
  const handle=e.currentTarget
  const row=handle.closest<HTMLElement>('.row')
  if(!row)return
  const pointerId=e.pointerId
  const box=row.getBoundingClientRect(),x=e.clientX,y=e.clientY
  const isAndroid=!!row.closest('[data-android-list]')
  const scrollHost=row.closest<HTMLElement>('[data-android-list]')||row.closest<HTMLElement>('.column')?.querySelector<HTMLElement>('.tasks')||null
  let ghost:HTMLElement|undefined,target:HTMLElement|null=null,action:Action|undefined
  let dragging=false,blocked=false,settling=false,destY=box.top
  let lastX=x,lastY=y,curDx=0,curDy=0,tilt=0,raf=0
  // Cached peer geometry captured once at pickup so pointermove never forces layout reflow.
  let peers:HTMLElement[]=[],peerTops:number[]=[],peerHeights:number[]=[],peerMids:number[]=[]
  let startIndex=-1,lastDest=-1,scrollStart=0
  const isHandle=handle.classList.contains('sortHandle')
  const touch=e.pointerType==='touch'&&!isHandle
  const pressTimer=touch?window.setTimeout(()=>{if(!blocked&&!dragging)row.classList.add('pressing')},45):0
  const timer=touch?window.setTimeout(()=>begin(),200):0
  function hostEl(){return row!.closest('main')||document.body}
  function paintGhost(){
    if(!ghost)return
    if(isAndroid){
      ghost.style.transform='translate3d('+curDx.toFixed(1)+'px,'+curDy.toFixed(1)+'px,0) scale(1.04) rotate('+tilt.toFixed(2)+'deg)'
    }else{
      ghost.style.transform='translate3d('+curDx+'px,'+curDy+'px,0) scale(1.02)'
    }
  }
  function cachePeers(){
    if(!scrollHost)return
    scrollStart=scrollHost.scrollTop
    peers=Array.from(scrollHost.querySelectorAll<HTMLElement>('.row'))
      .filter(el=>el.dataset.group===row!.dataset.group&&(!isAndroid||el.dataset.parent===row!.dataset.parent))
    startIndex=peers.indexOf(row!)
    lastDest=startIndex
    peerTops=[];peerHeights=[];peerMids=[]
    for(const node of peers){
      const r=node.getBoundingClientRect()
      peerTops.push(r.top)
      peerHeights.push(r.height)
      peerMids.push(r.top+r.height/2)
    }
  }
  function applyDisplacement(dest:number){
    if(dest===lastDest)return
    lastDest=dest
    const step=isAndroid?box.height:box.height+5
    const scrollDelta=scrollHost?scrollHost.scrollTop-scrollStart:0
    for(let i=0;i<peers.length;i++){
      const node=peers[i]
      if(i===startIndex)continue
      if(i>startIndex&&i<=dest){
        node.classList.add('displaced')
        node.style.transform='translate3d(0,'+(-step)+'px,0)'
      }else if(i<startIndex&&i>=dest){
        node.classList.add('displaced')
        node.style.transform='translate3d(0,'+step+'px,0)'
      }else if(node.classList.contains('displaced')){
        node.classList.remove('displaced')
        node.style.transform=''
      }
    }
    if(dest===startIndex){
      destY=box.top-scrollDelta
      action=undefined
    }else{
      const naturalTop=peerTops[dest]-scrollDelta
      destY=dest>startIndex?naturalTop+peerHeights[dest]-box.height:naturalTop
      action={kind:'reorder',id,anchor:peers[dest].dataset.item!,after:dest>startIndex}
    }
  }
  function begin(){
    if(blocked||dragging||!row)return
    clearTimeout(pressTimer)
    row.classList.remove('pressing')
    dragging=true
    try{window.getSelection?.()?.removeAllRanges()}catch{}
    try{navigator.vibrate?.(16)}catch{}
    cachePeers()
    const computed=getComputedStyle(row)
    ghost=row.cloneNode(true) as HTMLElement
    ghost.classList.remove('pressing','lifted','displaced','flash')
    ghost.classList.add('ghost')
    ghost.style.cssText=''
    Object.assign(ghost.style,{
      position:'fixed',
      margin:'0',
      width:box.width+'px',
      height:box.height+'px',
      left:box.left+'px',
      top:box.top+'px',
      padding:computed.padding,
      fontSize:computed.fontSize,
      lineHeight:computed.lineHeight,
      boxSizing:'border-box',
      pointerEvents:'none',
      transformOrigin:'50% 50%'
    })
    for(const prop of ['--depth','--item-color']){
      const val=row.style.getPropertyValue(prop)
      if(val)ghost.style.setProperty(prop,val)
    }
    const todoColor=row.getAttribute('data-todo-color')
    if(todoColor)ghost.setAttribute('data-todo-color',todoColor)
    hostEl().append(ghost)
    row.classList.add('lifted')
    document.body.classList.add('dragging')
    paintGhost()
    if(isAndroid){
      ghost.animate?.([
        {transform:'translate3d(0,0,0) scale(1) rotate(0deg)',boxShadow:'0 1px 4px rgba(12,35,88,.08)'},
        {transform:'translate3d('+curDx+'px,'+curDy+'px,0) scale(1.04) rotate('+tilt.toFixed(2)+'deg)',boxShadow:'0 22px 48px rgba(12,35,88,.22), 0 6px 16px rgba(12,35,88,.12)'}
      ],{duration:170,easing:'cubic-bezier(.22,1.2,.36,1)'})
      raf=requestAnimationFrame(tick)
    }
  }
  function clearTransforms(){
    target?.classList.remove('drop')
    for(const node of peers){
      if(node.classList.contains('displaced')){
        node.classList.remove('displaced')
        node.style.transform=''
      }
    }
    action=undefined
  }
  function evaluateAndroid(clientY:number){
    if(startIndex<0||!scrollHost)return
    const scrollDelta=scrollHost.scrollTop-scrollStart
    const probeY=clientY+scrollDelta
    let dest=startIndex
    for(let i=0;i<peerMids.length;i++){
      if(i<startIndex&&probeY<peerMids[i])dest=Math.min(dest,i)
      else if(i>startIndex&&probeY>peerMids[i])dest=Math.max(dest,i)
    }
    applyDisplacement(dest)
    if(dest===startIndex)destY=box.top-scrollDelta
    else destY=(dest>startIndex?peerTops[dest]+peerHeights[dest]-box.height:peerTops[dest])-scrollDelta
  }
  function evaluateDesktop(clientX:number,clientY:number){
    const under=document.elementFromPoint(clientX,clientY)
    const column=under?.closest<HTMLElement>('.column')
    if(!column){clearTransforms();return}
    const scroll=column.querySelector<HTMLElement>('.tasks')!
    const r=scroll.getBoundingClientRect()
    if(clientY>r.bottom-36)scroll.scrollTop+=10
    if(clientY<r.top+36)scroll.scrollTop-=10
    if(column!==row!.closest('.column')){
      clearTransforms()
      const parent=column.dataset.parent==='root'?null:column.dataset.parent!
      target=under?.closest<HTMLElement>('.row')||column
      const into=target.dataset.item||parent
      if(id!==into){target.classList.add('drop');action={kind:'move',id,into}}
      return
    }
    target?.classList.remove('drop')
    const scrollDelta=scrollHost?scrollHost.scrollTop-scrollStart:0
    const probeY=clientY+scrollDelta
    let dest=startIndex
    for(let i=0;i<peerMids.length;i++){
      if(i<startIndex&&probeY<peerMids[i])dest=Math.min(dest,i)
      else if(i>startIndex&&probeY>peerMids[i])dest=Math.max(dest,i)
    }
    applyDisplacement(dest)
  }
  function tick(){
    if(!dragging||!isAndroid)return
    if(Math.abs(tilt)>0.06){
      tilt*=0.82
      if(Math.abs(tilt)<=0.06)tilt=0
      paintGhost()
    }
    if(scrollHost){
      const r=scrollHost.getBoundingClientRect()
      const edge=74
      let delta=0
      if(lastY>r.bottom-edge)delta=Math.min(13,Math.ceil((lastY-(r.bottom-edge))/5))
      else if(lastY<r.top+edge)delta=-Math.min(13,Math.ceil((r.top+edge-lastY)/5))
      if(delta!==0){
        const prev=scrollHost.scrollTop
        scrollHost.scrollTop+=delta
        if(scrollHost.scrollTop!==prev)evaluateAndroid(lastY)
      }
    }
    raf=requestAnimationFrame(tick)
  }
  const move=(p:PointerEvent)=>{
    if(p.pointerId!==pointerId)return
    const vx=p.clientX-lastX
    lastX=p.clientX;lastY=p.clientY
    const dx=p.clientX-x,dy=p.clientY-y
    if(!dragging&&Math.hypot(dx,dy)<8)return
    if(!dragging&&touch){end(false);return}
    curDx=dx;curDy=dy
    if(isAndroid){
      const targetTilt=Math.max(-4,Math.min(4,vx*0.22))
      tilt=tilt*0.68+targetTilt*0.32
    }
    begin();if(!ghost)return
    p.preventDefault()
    paintGhost()
    if(isAndroid)evaluateAndroid(p.clientY)
    else evaluateDesktop(p.clientX,p.clientY)
  }
  const stopTouch=(ev:TouchEvent)=>{if(dragging)ev.preventDefault()}
  function finishCleanup(instant=false,commit?:()=>void){
    if(instant&&scrollHost)scrollHost.classList.add('no-anim')
    const cleanup=()=>{
      clearTransforms()
      ghost?.remove();ghost=undefined
      row?.classList.remove('lifted','pressing')
      document.body.classList.remove('dragging')
      settling=false
      if(instant&&scrollHost){
        requestAnimationFrame(()=>scrollHost.classList.remove('no-anim'))
      }
    }
    if(commit){
      commit()
      // Let React commit the reordered DOM before dropping the ghost and displaced transforms.
      requestAnimationFrame(cleanup)
      return
    }
    cleanup()
  }
  function end(commit=false){
    if(settling)return
    blocked=true;clearTimeout(timer);clearTimeout(pressTimer)
    if(raf){cancelAnimationFrame(raf);raf=0}
    row?.classList.remove('pressing')
    window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',cancel)
    window.removeEventListener('touchmove',stopTouch)
    window.removeEventListener('keydown',key,true);window.removeEventListener('blur',abort)
    if(!dragging)return
    dragging=false
    const op=commit?action:undefined
    const stop=(event:MouseEvent)=>{
      if(handle.contains(event.target as Node)){event.preventDefault();event.stopPropagation()}
    }
    window.addEventListener('click',stop,true);setTimeout(()=>window.removeEventListener('click',stop,true),280)
    if(isAndroid&&ghost){
      settling=true
      const targetOffset=op?.kind==='reorder'?destY-box.top:0
      ghost.style.transition='transform .2s cubic-bezier(.22,1,.36,1), box-shadow .2s ease'
      ghost.style.transform='translate3d(0,'+targetOffset.toFixed(1)+'px,0) scale(1) rotate(0deg)'
      ghost.style.boxShadow='0 2px 10px rgba(12,35,88,.10)'
      window.setTimeout(()=>{
        // Commit while transitions are suppressed so swapping displaced rows with reordered DOM never flashes.
        finishCleanup(true,op?()=>{void apply(op)}:undefined)
      },205)
      return
    }
    finishCleanup(true,op?()=>{void apply(op)}:undefined)
  }
  const abort=()=>end(false)
  const cancel=(p:PointerEvent)=>{if(p.pointerId===pointerId)end(false)}
  const up=(p:PointerEvent)=>{if(p.pointerId!==pointerId)return;end(true)}
  const key=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();end(false)}}
  window.addEventListener('pointermove',move,{passive:false});window.addEventListener('pointerup',up)
  window.addEventListener('touchmove',stopTouch,{passive:false})
  window.addEventListener('pointercancel',cancel);window.addEventListener('keydown',key,true);window.addEventListener('blur',abort)
}

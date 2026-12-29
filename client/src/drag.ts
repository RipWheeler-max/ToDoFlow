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
  const isHandle=handle.classList.contains('sortHandle')
  const touch=e.pointerType==='touch'&&!isHandle
  const pressTimer=touch?window.setTimeout(()=>{if(!blocked&&!dragging)row.classList.add('pressing')},50):0
  const timer=touch?window.setTimeout(()=>begin(),210):0
  function hostEl(){return row!.closest('main')||document.body}
  function paintGhost(){
    if(!ghost)return
    if(isAndroid){
      ghost.style.transform='translate3d('+curDx+'px,'+curDy+'px,0) scale(1.045) rotate('+tilt.toFixed(2)+'deg)'
    }else{
      ghost.style.transform='translate3d('+curDx+'px,'+curDy+'px,0) scale(1.02)'
    }
  }
  function begin(){
    if(blocked||dragging||!row)return
    clearTimeout(pressTimer)
    row.classList.remove('pressing')
    dragging=true
    try{window.getSelection?.()?.removeAllRanges()}catch{}
    try{navigator.vibrate?.(16)}catch{}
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
    const depth=row.style.getPropertyValue('--depth')
    const itemColor=row.style.getPropertyValue('--item-color')
    if(depth)ghost.style.setProperty('--depth',depth)
    if(itemColor)ghost.style.setProperty('--item-color',itemColor)
    hostEl().append(ghost)
    row.classList.add('lifted')
    document.body.classList.add('dragging')
    paintGhost()
    if(isAndroid){
      ghost.animate?.([
        {transform:'translate3d(0,0,0) scale(1) rotate(0deg)',boxShadow:'0 1px 4px rgba(12,35,88,.08)'},
        {transform:'translate3d('+curDx+'px,'+curDy+'px,0) scale(1.045) rotate('+tilt.toFixed(2)+'deg)',boxShadow:'0 24px 54px rgba(12,35,88,.24), 0 8px 18px rgba(12,35,88,.12)'}
      ],{duration:190,easing:'cubic-bezier(.22,1.25,.36,1)'})
      raf=requestAnimationFrame(tick)
    }
  }
  function clear(){
    target?.classList.remove('drop')
    document.querySelectorAll<HTMLElement>('.displaced').forEach(r=>{r.classList.remove('displaced');r.style.transform=''})
    destY=box.top
    action=undefined
  }
  function evaluate(clientX:number,clientY:number){
    const column=isAndroid?scrollHost:document.elementFromPoint(clientX,clientY)?.closest<HTMLElement>('.column')
    clear()
    if(!column)return
    const android=column.hasAttribute('data-android-list')
    const peers=Array.from(column.querySelectorAll<HTMLElement>('.row')).filter(el=>el.dataset.group===row!.dataset.group&&(!android||el.dataset.parent===row!.dataset.parent))
    const start=peers.indexOf(row!)
    if(start<0)return
    let dest=start
    peers.forEach((node,i)=>{
      const rect=node.getBoundingClientRect()
      const matrix=getComputedStyle(node).transform
      const shift=matrix==='none'?0:new DOMMatrix(matrix).m42
      const middle=rect.top+rect.height/2-shift
      if(i<start&&clientY<middle)dest=Math.min(dest,i)
      if(i>start&&clientY>middle)dest=Math.max(dest,i)
    })
    if(start!==dest){
      const step=android?box.height:box.height+5
      peers.forEach((node,i)=>{
        if((i>start&&i<=dest)||(i<start&&i>=dest)){
          node.classList.add('displaced')
          node.style.transform='translate3d(0,'+(step*(start>dest?1:-1))+'px,0)'
        }
      })
      if(android){
        const destNode=peers[dest]
        const destRect=destNode.getBoundingClientRect()
        const destMatrix=getComputedStyle(destNode).transform
        const destShift=destMatrix==='none'?0:new DOMMatrix(destMatrix).m42
        const naturalTop=destRect.top-destShift
        destY=dest>start?naturalTop+destRect.height-box.height:naturalTop
      }
      action={kind:'reorder',id,anchor:peers[dest].dataset.item!,after:dest>start}
    }else if(android){
      const rect=row!.getBoundingClientRect()
      destY=rect.top
    }
  }
  function tick(){
    if(!dragging||!isAndroid)return
    // Smoothly settle velocity tilt back to 0 when the finger holds steady.
    if(Math.abs(tilt)>0.05){
      tilt*=0.82
      if(Math.abs(tilt)<=0.05)tilt=0
      paintGhost()
    }
    if(scrollHost){
      const r=scrollHost.getBoundingClientRect()
      const edge=74
      let delta=0
      if(lastY>r.bottom-edge)delta=Math.min(14,Math.ceil((lastY-(r.bottom-edge))/4.5))
      else if(lastY<r.top+edge)delta=-Math.min(14,Math.ceil((r.top+edge-lastY)/4.5))
      if(delta!==0){
        const prev=scrollHost.scrollTop
        scrollHost.scrollTop+=delta
        if(scrollHost.scrollTop!==prev)evaluate(lastX,lastY)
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
      const targetTilt=Math.max(-4.5,Math.min(4.5,vx*0.24))
      tilt=tilt*0.66+targetTilt*0.34
    }
    begin();if(!ghost)return
    p.preventDefault()
    paintGhost()
    if(!isAndroid){
      const under=document.elementFromPoint(p.clientX,p.clientY)
      const column=under?.closest<HTMLElement>('.column')
      if(column){
        const scroll=column.querySelector<HTMLElement>('.tasks')!
        const r=scroll.getBoundingClientRect()
        if(p.clientY>r.bottom-36)scroll.scrollTop+=10
        if(p.clientY<r.top+36)scroll.scrollTop-=10
        if(column!==row.closest('.column')||p.altKey){
          clear()
          const parent=column.dataset.parent==='root'?null:column.dataset.parent!
          target=under?.closest<HTMLElement>('.row')||column
          const into=target.dataset.item||parent
          if(id!==into){target.classList.add('drop');action={kind:'move',id,into}}
          return
        }
      }
    }
    evaluate(p.clientX,p.clientY)
  }
  const stopTouch=(ev:TouchEvent)=>{if(dragging)ev.preventDefault()}
  function finishCleanup(){
    clear()
    ghost?.remove();ghost=undefined
    row?.classList.remove('lifted','pressing')
    document.body.classList.remove('dragging')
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
      ghost.style.transition='transform .22s cubic-bezier(.22,1.12,.36,1), box-shadow .22s ease, opacity .18s ease'
      ghost.style.transform='translate3d(0,'+targetOffset+'px,0) scale(1) rotate(0deg)'
      ghost.style.boxShadow='0 2px 10px rgba(12,35,88,.10)'
      window.setTimeout(()=>{
        finishCleanup()
        settling=false
        if(op)apply(op)
      },215)
      return
    }
    finishCleanup()
    if(op)apply(op)
  }
  const abort=()=>end(false)
  const cancel=(p:PointerEvent)=>{if(p.pointerId===pointerId)end(false)}
  const up=(p:PointerEvent)=>{if(p.pointerId!==pointerId)return;end(true)}
  const key=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();end(false)}}
  window.addEventListener('pointermove',move,{passive:false});window.addEventListener('pointerup',up)
  window.addEventListener('touchmove',stopTouch,{passive:false})
  window.addEventListener('pointercancel',cancel);window.addEventListener('keydown',key,true);window.addEventListener('blur',abort)
}

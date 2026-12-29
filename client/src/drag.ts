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
  let ghost:HTMLElement|undefined,dropLine:HTMLElement|undefined,target:HTMLElement|null=null,action:Action|undefined
  let dragging=false,blocked=false,settling=false,destY=box.top,lastY=y,raf=0
  const isHandle=handle.classList.contains('sortHandle')
  const touch=e.pointerType==='touch'&&!isHandle
  const pressTimer=touch?window.setTimeout(()=>{if(!blocked&&!dragging)row.classList.add('pressing')},55):0
  const timer=touch?window.setTimeout(()=>begin(),250):0
  function hostEl(){return row!.closest('main')||document.body}
  function updateDropLine(top:number,visible:boolean){
    if(!isAndroid)return
    if(!dropLine){
      dropLine=document.createElement('div')
      dropLine.className='ah-drop-line'
      hostEl().append(dropLine)
    }
    dropLine.style.opacity=visible?'1':'0'
    dropLine.style.left=(box.left+12)+'px'
    dropLine.style.width=Math.max(40,box.width-24)+'px'
    dropLine.style.transform='translate3d(0,'+top+'px,0)'
  }
  function begin(){
    if(blocked||dragging||!row)return
    clearTimeout(pressTimer)
    row.classList.remove('pressing')
    dragging=true
    try{window.getSelection?.()?.removeAllRanges()}catch{}
    try{navigator.vibrate?.(14)}catch{}
    ghost=row.cloneNode(true) as HTMLElement
    ghost.classList.add('ghost')
    ghost.style.cssText=''
    Object.assign(ghost.style,{
      width:box.width+'px',
      height:box.height+'px',
      left:box.left+'px',
      top:box.top+'px',
      transform:'translate3d(0,0,0) scale('+(isAndroid?'1.025':'1.02')+')'
    })
    hostEl().append(ghost)
    row.classList.add('lifted')
    document.body.classList.add('dragging')
    if(isAndroid){
      ghost.animate?.([
        {transform:'translate3d(0,0,0) scale(1)',opacity:.92},
        {transform:'translate3d(0,0,0) scale(1.025)',opacity:1}
      ],{duration:130,easing:'cubic-bezier(.2,.85,.25,1)'})
      raf=requestAnimationFrame(autoScroll)
    }
  }
  function clear(){
    target?.classList.remove('drop')
    document.querySelectorAll<HTMLElement>('.displaced').forEach(r=>{r.classList.remove('displaced');r.style.transform=''})
    if(dropLine)dropLine.style.opacity='0'
    destY=box.top
    action=undefined
  }
  function evaluate(clientX:number,clientY:number){
    const under=document.elementFromPoint(clientX,clientY)
    const column=under?.closest<HTMLElement>('.column,[data-android-list]')
    clear()
    if(!column)return
    const parent=column.dataset.parent==='root'?null:column.dataset.parent!
    const android=column.hasAttribute('data-android-list')
    if(!android&&(column!==row!.closest('.column'))){
      target=under?.closest<HTMLElement>('.row')||column
      const into=target.dataset.item||parent
      if(id!==into){target.classList.add('drop');action={kind:'move',id,into}}
      return
    }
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
      const destNode=peers[dest]
      const destRect=destNode.getBoundingClientRect()
      const destMatrix=getComputedStyle(destNode).transform
      const destShift=destMatrix==='none'?0:new DOMMatrix(destMatrix).m42
      const naturalTop=destRect.top-destShift
      if(android){
        const naturalBottom=naturalTop+destRect.height
        destY=dest>start?naturalBottom-box.height:naturalTop
        updateDropLine(dest>start?naturalBottom:naturalTop,true)
      }
      action={kind:'reorder',id,anchor:peers[dest].dataset.item!,after:dest>start}
    }
  }
  function autoScroll(){
    if(!dragging||!isAndroid||!scrollHost)return
    const r=scrollHost.getBoundingClientRect()
    const edge=56
    let delta=0
    if(lastY>r.bottom-edge)delta=Math.min(12,Math.ceil((lastY-(r.bottom-edge))/5))
    else if(lastY<r.top+edge)delta=-Math.min(12,Math.ceil((r.top+edge-lastY)/5))
    if(delta!==0){
      const prev=scrollHost.scrollTop
      scrollHost.scrollTop+=delta
      if(scrollHost.scrollTop!==prev)evaluate(x,lastY)
    }
    raf=requestAnimationFrame(autoScroll)
  }
  const move=(p:PointerEvent)=>{
    if(p.pointerId!==pointerId)return
    const dx=p.clientX-x,dy=p.clientY-y
    lastY=p.clientY
    if(!dragging&&Math.hypot(dx,dy)<8)return
    if(!dragging&&touch){end(false);return}
    begin();if(!ghost)return
    p.preventDefault()
    const dampX=isAndroid?Math.max(-8,Math.min(8,dx*0.08)):dx
    ghost.style.transform='translate3d('+dampX+'px,'+dy+'px,0) scale('+(isAndroid?'1.025':'1.02')+')'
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
    ghost?.remove();dropLine?.remove()
    ghost=undefined;dropLine=undefined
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
    window.addEventListener('click',stop,true);setTimeout(()=>window.removeEventListener('click',stop,true),260)
    if(isAndroid&&ghost&&op?.kind==='reorder'){
      settling=true
      if(dropLine)dropLine.style.opacity='0'
      const targetOffset=destY-box.top
      ghost.style.transition='transform .125s cubic-bezier(.2,.88,.25,1), box-shadow .125s ease'
      ghost.style.transform='translate3d(0,'+targetOffset+'px,0) scale(1)'
      ghost.style.boxShadow='0 2px 8px rgba(10,31,69,.10)'
      window.setTimeout(()=>{
        finishCleanup()
        settling=false
        apply(op)
      },125)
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

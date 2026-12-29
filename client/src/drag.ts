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
  let ghost:HTMLElement|undefined,target:HTMLElement|null=null,action:Action|undefined
  let dragging=false,blocked=false
  const isHandle=handle.classList.contains('sortHandle')
  const touch=e.pointerType==='touch'&&!isHandle
  const timer=touch?window.setTimeout(()=>begin(),260):0
  function begin(){
    if(blocked||dragging||!row)return
    dragging=true
    try{window.getSelection?.()?.removeAllRanges()}catch{}
    try{navigator.vibrate?.(12)}catch{}
    ghost=row.cloneNode(true) as HTMLElement
    ghost.classList.add('ghost')
    Object.assign(ghost.style,{width:box.width+'px',height:box.height+'px',left:box.left+'px',top:box.top+'px'})
    const host=row.closest('main')||document.body
    host.append(ghost);row.classList.add('lifted')
    document.body.classList.add('dragging')
  }
  function clear(){
    target?.classList.remove('drop')
    document.querySelectorAll<HTMLElement>('.displaced').forEach(r=>{r.classList.remove('displaced');r.style.transform=''})
    action=undefined
  }
  const move=(p:PointerEvent)=>{
    if(p.pointerId!==pointerId)return
    const dx=p.clientX-x,dy=p.clientY-y
    if(!dragging&&Math.hypot(dx,dy)<8)return
    if(!dragging&&touch){end();return}
    begin();if(!ghost)return
    p.preventDefault()
    ghost.style.transform='translate3d('+dx+'px,'+dy+'px,0) scale(1.02)'
    const under=document.elementFromPoint(p.clientX,p.clientY)
    const column=under?.closest<HTMLElement>('.column,[data-android-list]')
    clear()
    if(!column)return
    const parent=column.dataset.parent==='root'?null:column.dataset.parent!
    const android=column.hasAttribute('data-android-list')
    const scroll=android?column:column.querySelector<HTMLElement>('.tasks')!
    const r=scroll.getBoundingClientRect()
    if(p.clientY>r.bottom-36)scroll.scrollTop+=10
    if(p.clientY<r.top+36)scroll.scrollTop-=10
    if(!android&&(column!==row.closest('.column')||p.altKey)){
      target=under?.closest<HTMLElement>('.row')||column
      const into=target.dataset.item||parent
      if(id!==into){target.classList.add('drop');action={kind:'move',id,into}}
    }else{
      const peers=Array.from(column.querySelectorAll<HTMLElement>('.row')).filter(el=>el.dataset.group===row.dataset.group&&(!android||el.dataset.parent===row.dataset.parent))
      const start=peers.indexOf(row)
      let dest=start
      peers.forEach((node,i)=>{
        const rect=node.getBoundingClientRect()
        const matrix=getComputedStyle(node).transform
        const shift=matrix==='none'?0:new DOMMatrix(matrix).m42
        const middle=rect.top+rect.height/2-shift
        if(i<start&&p.clientY<middle)dest=Math.min(dest,i)
        if(i>start&&p.clientY>middle)dest=Math.max(dest,i)
      })
      if(start!==dest){
        const step=android?box.height:box.height+5
        peers.forEach((node,i)=>{
          if((i>start&&i<=dest)||(i<start&&i>=dest)){
            node.classList.add('displaced');node.style.transform='translate3d(0,'+(step*(start>dest?1:-1))+'px,0)'
          }
        })
        action={kind:'reorder',id,anchor:peers[dest].dataset.item!,after:dest>start}
      }
    }
  }
  const stopTouch=(ev:TouchEvent)=>{if(dragging)ev.preventDefault()}
  function end(){
    blocked=true;clearTimeout(timer)
    window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',cancel)
    window.removeEventListener('touchmove',stopTouch)
    window.removeEventListener('keydown',key,true);window.removeEventListener('blur',end)
    if(!dragging)return
    dragging=false;clear()
    ghost?.remove();row?.classList.remove('lifted');document.body.classList.remove('dragging')
    const stop=(event:MouseEvent)=>{
      if(handle.contains(event.target as Node)){event.preventDefault();event.stopPropagation()}
    }
    window.addEventListener('click',stop,true);setTimeout(()=>window.removeEventListener('click',stop,true),220)
  }
  const cancel=(p:PointerEvent)=>{if(p.pointerId===pointerId)end()}
  const up=(p:PointerEvent)=>{if(p.pointerId!==pointerId)return;const op=action;end();if(op)apply(op)}
  const key=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();end()}}
  window.addEventListener('pointermove',move,{passive:false});window.addEventListener('pointerup',up)
  window.addEventListener('touchmove',stopTouch,{passive:false})
  window.addEventListener('pointercancel',cancel);window.addEventListener('keydown',key,true);window.addEventListener('blur',end)
}

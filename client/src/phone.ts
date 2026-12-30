import {useLayoutEffect} from 'react'

// Native adjustResize, a floating keyboard and browser chrome do not necessarily
// generate the same events. Use the visible rectangle without subtracting IME twice.
export function usePhoneViewport(enabled:boolean){
 useLayoutEffect(()=>{
  if(!enabled)return
  const root=document.documentElement,v=window.visualViewport
  let frame=0
  const timers:number[]=[]
  function clearTimers(){while(timers.length)clearTimeout(timers.pop())}
  function alignFocused(){
   const height=Math.min(innerHeight,v?.height||innerHeight)
   const input=document.activeElement
   const dialog=input?.closest<HTMLElement>('.dialog')
   if(!dialog||!input?.matches('input,textarea,select'))return
   const anchor=input.closest('label')||input
   const rect=anchor.getBoundingClientRect()
   const body=dialog.querySelector<HTMLElement>(':scope > .editorBody')
   if(body){
     const box=body.getBoundingClientRect()
     const top=box.top+10
     const bottom=box.bottom-16
     if(rect.top<top||rect.height>bottom-top)body.scrollTop+=rect.top-top
     else if(rect.bottom>bottom)body.scrollTop+=rect.bottom-bottom
     return
   }
   const box=dialog.getBoundingClientRect()
   const header=height>=210?dialog.querySelector<HTMLElement>(':scope > header'):null
   const top=box.top+(header&&getComputedStyle(header).position==='sticky'?header.offsetHeight:0)+10
   const stickyActions=dialog.querySelector<HTMLElement>(':scope > .actions:last-child')||
     input.closest('form')?.querySelector<HTMLElement>('.authSubmitBar')
   const stickyBottom=height>=210&&stickyActions&&getComputedStyle(stickyActions).position==='sticky'
     ?stickyActions.offsetHeight:0
   const bottom=box.bottom-stickyBottom-14
   if(rect.top<top||rect.height>bottom-top)dialog.scrollTop+=rect.top-top
   else if(rect.bottom>bottom)dialog.scrollTop+=rect.bottom-bottom
  }
  function measure(withFollowup=false){
   const height=Math.min(innerHeight,v?.height||innerHeight)
   root.style.setProperty('--phone-h',height+'px')
   root.style.setProperty('--phone-top',(v?.offsetTop||0)+'px')
   root.classList.toggle('shortPhone',height<350)
   root.classList.toggle('tinyPhone',height<210)
   cancelAnimationFrame(frame)
   frame=requestAnimationFrame(alignFocused)
   if(withFollowup){
    clearTimers()
    timers.push(window.setTimeout(()=>{
     const h=Math.min(innerHeight,v?.height||innerHeight)
     root.style.setProperty('--phone-h',h+'px')
     alignFocused()
    },180),window.setTimeout(()=>{
     const h=Math.min(innerHeight,v?.height||innerHeight)
     root.style.setProperty('--phone-h',h+'px')
     alignFocused()
    },360))
   }
  }
  const onResize=()=>measure(false)
  const onFocus=()=>measure(true)
  measure(false)
  window.addEventListener('resize',onResize)
  v?.addEventListener('resize',onResize)
  v?.addEventListener('scroll',onResize)
  document.addEventListener('focusin',onFocus)
  return()=>{
   cancelAnimationFrame(frame)
   clearTimers()
   window.removeEventListener('resize',onResize)
   v?.removeEventListener('resize',onResize)
   v?.removeEventListener('scroll',onResize)
   document.removeEventListener('focusin',onFocus)
   root.classList.remove('shortPhone','tinyPhone')
   root.style.removeProperty('--phone-h')
   root.style.removeProperty('--phone-top')
  }
 },[enabled])
}

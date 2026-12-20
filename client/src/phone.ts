import {useLayoutEffect} from 'react'

// Native adjustResize, a floating keyboard and browser chrome do not necessarily
// generate the same events. Use the visible rectangle without subtracting IME twice.
export function usePhoneViewport(enabled:boolean){
 useLayoutEffect(()=>{
  if(!enabled)return
  const root=document.documentElement,v=window.visualViewport
  let frame=0
  function measure(){
   const height=Math.min(innerHeight,v?.height||innerHeight)
   root.style.setProperty('--phone-h',height+'px')
   root.style.setProperty('--phone-top',(v?.offsetTop||0)+'px')
   root.classList.toggle('shortPhone',height<350)
   root.classList.toggle('tinyPhone',height<210)
   cancelAnimationFrame(frame)
   frame=requestAnimationFrame(()=>{
    const input=document.activeElement
    const dialog=input?.closest<HTMLElement>('.dialog')
    if(!dialog||!input?.matches('input,textarea,select'))return
    const rect=input.getBoundingClientRect()
    const box=dialog.getBoundingClientRect()
    const top=box.top+(height>=210?dialog.querySelector('header')?.offsetHeight||0:0)+8
    const actions=dialog.querySelector<HTMLElement>(':scope > .actions:last-child')||
      input.closest('form')?.querySelector<HTMLElement>('button[type=submit]')
    const bottom=box.bottom-(height>=210?actions?.offsetHeight||0:0)-8
    if(rect.top<top||rect.height>bottom-top)dialog.scrollTop+=rect.top-top
    else if(rect.bottom>bottom)dialog.scrollTop+=rect.bottom-bottom
   })
  }
  measure()
  window.addEventListener('resize',measure)
  v?.addEventListener('resize',measure)
  v?.addEventListener('scroll',measure)
  document.addEventListener('focusin',measure)
  return()=>{
   cancelAnimationFrame(frame)
   window.removeEventListener('resize',measure)
   v?.removeEventListener('resize',measure)
   v?.removeEventListener('scroll',measure)
   document.removeEventListener('focusin',measure)
   root.classList.remove('shortPhone','tinyPhone')
   root.style.removeProperty('--phone-h')
   root.style.removeProperty('--phone-top')
  }
 },[enabled])
}

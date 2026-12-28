// Many platforms emit both focus and visibilitychange on one switch.
// Coalesce them, allowing the foreground window to paint before querying SQLite.
export function focusRefresh(check:()=>Promise<void>,ready:()=>boolean,quiet:()=>number){
 let closed=false,timer:ReturnType<typeof setTimeout>|undefined
 function cancel(){clearTimeout(timer);timer=undefined}
 function resume(){
  cancel()
  if(closed||!ready())return
  timer=setTimeout(()=>{
   timer=undefined
   if(!closed&&ready()&&quiet()>=900)void check()
  },100)
 }
 return {resume,cancel,stop(){closed=true;cancel()}}
}
export function backgroundDelay(native:boolean,focused:boolean){
 return native?focused?2400:12000:2400
}

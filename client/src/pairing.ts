// One in-memory attempt per dialog. Keep a redeemed grant for a failed initial
// download so retrying never consumes the same single-use approval twice.
export type Attempt={secret:string,started:number,grant?:string}
export function newAttempt():Attempt{
 const secret=Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('')
 return {secret,started:Date.now()}
}
export async function challengeOf(attempt:Attempt){
 const result=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(attempt.secret))
 return Array.from(new Uint8Array(result),v=>v.toString(16).padStart(2,'0')).join('')
}
export function pairWatcher(check:()=>Promise<boolean>,canCheck:()=>boolean){
 let closed=false,running=false,timer:ReturnType<typeof setTimeout>|undefined
 let delay=1600
 function schedule(ms:number){
  clearTimeout(timer)
  if(!closed)timer=setTimeout(poll,ms)
 }
 async function poll(){
  if(closed||running)return
  if(!canCheck()){schedule(5000);return}
  running=true
  try{
   if(await check()){stop();return}
   delay=Math.min(delay*1.6,12000)
  }finally{running=false}
  schedule(delay)
 }
 function stop(){closed=true;clearTimeout(timer)}
 function resume(){if(!running&&canCheck()){delay=1600;schedule(80)}}
 schedule(2200)
 return {resume,stop}
}

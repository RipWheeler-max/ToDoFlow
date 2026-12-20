// Android WebView is updated separately from the OS. Some installations have
// getRandomValues but lack randomUUID. Keep IDs compatible with native clients.
export function randomId(){
 const bytes=crypto.getRandomValues(new Uint8Array(16))
 bytes[6]=(bytes[6]&15)|64
 bytes[8]=(bytes[8]&63)|128
 const hex=Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('')
 return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-')
}
if(globalThis.crypto&&!crypto.randomUUID)
 Object.defineProperty(crypto,'randomUUID',{configurable:true,value:randomId})
if(!Array.prototype.at)
 Object.defineProperty(Array.prototype,'at',{configurable:true,writable:true,value:function(this:unknown[],i:number){
  const index=Math.trunc(i)||0
  return this[index<0?this.length+index:index]
 }})
if(typeof AbortSignal!=='undefined'&&!AbortSignal.timeout){
 Object.defineProperty(AbortSignal,'timeout',{configurable:true,value:(ms:number)=>{
  const controller=new AbortController()
  setTimeout(()=>controller.abort(),ms)
  return controller.signal
 }})
}

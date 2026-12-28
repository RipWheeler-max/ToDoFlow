import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {registerHooks} from 'node:module'
import {setImmediate as settle} from 'node:timers/promises'

test('网页登录页在所有路径上均不渲染 Google 登录按钮',async t=>{
 const nodes={}
 const html=readFileSync(new URL('login.html',import.meta.url),'utf8')
 for(const [tag,id] of html.matchAll(/<[^>]*\bid="([^"]+)"[^>]*>/g)){
  nodes[id]={value:'',disabled:false,hidden:tag.includes(' hidden'),textContent:'',
   setAttribute(k,v){this[k]=v},focus(){},reportValidity(){return !!this.value}}
 }
 const set=(key,value)=>{
   const before=Object.getOwnPropertyDescriptor(globalThis,key)
   Object.defineProperty(globalThis,key,{value,configurable:true})
   t.after(()=>before?Object.defineProperty(globalThis,key,before):delete globalThis[key])
 }
 set('location',{search:'',hash:'',replace(){}})
 set('document',{getElementById:id=>nodes[id]})
 set('history',{replaceState(){}})
 set('fetch',async()=>Response.json({emailAuth:true,mailCode:true,firebase:null}))
 const hooks=registerHooks({resolve(spec,context,next){
  if(spec==='./email.mjs')return {url:new URL('../client/src/email.mjs',import.meta.url).href,shortCircuit:true}
  if(spec.startsWith('https://www.gstatic.com/'))throw Error('unexpected external import: '+spec)
  return next(spec,context)
 }})
 t.after(()=>hooks.deregister())
 await import('./login.js?no-google='+crypto.randomUUID())
 await settle()
 assert.equal(nodes.emailLogin.hidden,false)
 assert.equal(nodes.google.hidden,true)
})

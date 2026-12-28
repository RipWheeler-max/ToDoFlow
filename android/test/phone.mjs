// Execute our packaged WebView script against the real Worker and in-memory SQL.
// Simulate Android native calls and just the IndexedDB transactions used by portable.ts.
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import {runInNewContext} from 'node:vm'
import {setTimeout as sleep} from 'node:timers/promises'
import assert from 'node:assert/strict'
import {isolated} from '../../cloud/test-fixture.mjs'

const {parseHTML}=createRequire(import.meta.url)('linkedom')
const {version}=JSON.parse(readFileSync(new URL('../version.json',import.meta.url)))
const apk=fileURLToPath(new URL('../build/ToDoFlow-Android-'+version+'.apk',import.meta.url))
const html=execFileSync('unzip',['-p',apk,'assets/index.html'],{encoding:'utf8',maxBuffer:4*1024*1024})
assert.ok(html===readFileSync(new URL('../../client/dist/ToDoFlow-Next.html',import.meta.url),'utf8'),
  'APK and portable build differ. Rebuild the Android package before testing.')
const program=html.match(/<script type="module">([\s\S]*?)<\/script>/)?.[1]
assert.ok(program,'Missing packaged module')
const photo='data:image/png;base64,'+readFileSync(new URL('../../client/public/icon-512.png',import.meta.url),'base64')

function memoryStore(rows){
  return {open(){
    const request={result:{transaction(){
      const tx={objectStore:()=>({
        get(key){
          const read={}
          queueMicrotask(()=>{
            read.result=structuredClone(rows.get(key))
            read.onsuccess()
            if(!tx.aborted)tx.oncomplete()
          })
          return read
        },
        put(value,key){rows.set(key,structuredClone(value))}
      }),abort(){tx.aborted=true;tx.onabort()}}
      return tx
    }}}
    queueMicrotask(()=>request.onsuccess())
    return request
  }}
}

export function phone(t,items=[]){
  const cloud=isolated(t)
  const rows=new Map([['current',{revision:1,op:crypto.randomUUID(),items}]])
  const state={key:'',profile:'',challenge:'',ticket:'',redeems:0,reloads:0,online:true,avatar:true,writes:0}
  let dom,dispose=()=>{}
  t.after(()=>dispose())
  const current=()=>dom.document.body.textContent
  const find=label=>[...dom.document.querySelectorAll('button')].find(el=>
    el.textContent.trim()===label||el.getAttribute('aria-label')===label||el.title===label)
  const wait=async (predicate,label='DOM state')=>{
    for(let i=0;i<180;i++){
      if(predicate())return
      await sleep(12)
    }
    assert.fail('Timed out waiting for '+label+' · '+current().slice(0,250))
  }
  const tap=async label=>{
    await wait(()=>find(label)&&!find(label).disabled,label)
    find(label).click()
    await sleep(12)
  }
  function load(){
    dispose()
    const timers=new Set()
    let stopped=false
    const delay=(fn,ms,...args)=>{
      if(stopped)return
      const timer=setTimeout(()=>{timers.delete(timer);if(!stopped)fn(...args)},ms)
      timers.add(timer)
      return timer
    }
    dispose=()=>{stopped=true;for(const id of timers)clearTimeout(id)}
    const interval=(fn,ms)=>{
      const timer=setInterval(()=>{if(!stopped)fn()},ms)
      timers.add(timer)
      return timer
    }
    const {document,window}=parseHTML(html)
    const events=new window.EventTarget()
    const location=new URL('https://appassets.androidplatform.net/index.html?preview=android')
    location.reload=()=>{state.reloads++;load()}
    const reply=(id,status,data)=>delay(()=>dom.toDoFlowReply(id,status,
      data?Buffer.from(JSON.stringify(data)).toString('base64'):''),1)
    async function send(id,result){
      const response=await result
      reply(id,response.status,response.ok?await response.json():null)
    }
    const bridge={
      currentKey:()=>state.key,
      currentProfile:()=>state.profile,
      useKey(key){this.endLogin();if(state.key!==key||!key)state.profile='';state.key=key},
      setProfile(key,data){if(state.key===key)state.profile=data},
      avatar(id){state.avatar?reply(id,200,{src:photo}):reply(id,404)},
      pair(challenge){state.ticket='';state.challenge=challenge},
      loginTicket:()=>state.ticket,
      endLogin(){state.challenge=state.ticket=''},
      service(id,action,json){
        if(action==='site'||action==='github')return reply(id,200,[])
        if(action==='android-redeem')state.redeems++
        else assert.equal(action,'logout')
        if(!state.online)return reply(id,0)
        const headers=action==='logout'?{authorization:'Bearer '+state.key}:{}
        return send(id,cloud.post('auth/'+action,JSON.parse(json),headers))
      },
      sync(id,key,body,known){
        if(!state.online)return reply(id,0)
        const headers={authorization:'Bearer '+key,'content-type':'application/json'}
        if(!body&&known>=0)headers['x-todoflow-revision']=String(known)
        if(body)state.writes++
        return send(id,cloud.sync(headers,body?JSON.parse(body):undefined))
      }
    }
    dom={document,location,ToDoFlowAndroid:bridge,indexedDB:memoryStore(rows),
      navigator:{userAgent:'Android',platform:'Android',get onLine(){return state.online}},
      console,URL,URLSearchParams,crypto,TextEncoder,TextDecoder,atob,btoa,performance,AbortSignal,
      innerHeight:720,innerWidth:360,matchMedia:()=>({matches:true}),queueMicrotask,
      setTimeout:delay,clearTimeout,setInterval:interval,clearInterval,
      requestAnimationFrame:fn=>delay(fn,1),cancelAnimationFrame:clearTimeout}
    for(const key of ['Event','HTMLElement','HTMLIFrameElement','Node','MutationObserver'])dom[key]=window[key]
    for(const key of ['addEventListener','removeEventListener','dispatchEvent'])dom[key]=events[key].bind(events)
    dom.HTMLElement.prototype.scrollIntoView??=()=>{}
    dom.window=dom.self=dom
    runInNewContext(program,dom,{filename:'apk.js',displayErrors:false})
  }
  const signal=type=>dom.dispatchEvent(new dom.Event(type))
  const resume=()=>{
    signal('focus');signal('todoflow-resume');signal('todoflow-resume')
    dom.document.dispatchEvent(new dom.Event('visibilitychange'))
  }
  async function authorize(uid,provider='google.com'){
    await wait(()=>state.challenge,'app challenge')
    const token=cloud.token(uid,{firebase:{sign_in_provider:provider}},{
      email:uid+'@example.test',providerUserInfo:[{providerId:'google.com',displayName:'晴天',photoUrl:'https://lh3.googleusercontent.com/a/avatar'}]
    })
    const result=await cloud.post('auth/android-login',{token,challenge:state.challenge})
    assert.equal(result.status,200)
    state.ticket=(await result.json()).ticket
    resume()
  }
  async function login(uid,provider){
    const reloads=state.reloads
    await tap('设置')
    await tap('登录或注册 · 云同步Google 或邮箱登录后自动同步')
    await authorize(uid,provider)
    await wait(()=>state.reloads>reloads&&find('新建项目'),'home after sign-in')
  }
  load()
  return {cloud,state,rows,find,wait,tap,signal,resume,authorize,login,current,query:selector=>dom.document.querySelector(selector)}
}

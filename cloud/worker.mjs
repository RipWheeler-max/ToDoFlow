import {mailReady} from './mailCode.mjs'
import {identity,config} from './identity.mjs'
import {ingest,accountDay,count,prune} from './insights.mjs'
import {emailAccess,webOwner} from './email.mjs'
import {syncWorkspace} from '../sync/worker/index.js'
import {assets,serviceOrigin} from './generated/assets.mjs'
import {devices,deviceOwner,digest,fail,reply} from './devices.mjs'

const baseHeaders={
  'cache-control':'private, no-store',
  'x-content-type-options':'nosniff',
  'referrer-policy':'no-referrer',
  'content-security-policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; base-uri 'none'; object-src 'none'; form-action 'none'; frame-ancestors 'none'"
}
function store(db,owner){
  return {
    read(small){
      const sql=small?'SELECT revision FROM personal_workspaces WHERE owner=?':
        'SELECT revision,last_op,payload FROM personal_workspaces WHERE owner=?'
      return db.prepare(sql).bind(owner).first()
    },
    commit(revision,op,payload){
      // Never recreate a previously cleared row on an update with a stale revision.
      if(revision===0)return db.prepare(
        'INSERT INTO personal_workspaces (owner,revision,last_op,payload,changed_ms) VALUES (?,1,?,?,?) ON CONFLICT(owner) DO NOTHING'
      ).bind(owner,op,payload,Date.now()).run()
      return db.prepare(
        'UPDATE personal_workspaces SET revision=revision+1,last_op=?,payload=?,changed_ms=? WHERE owner=? AND revision=?'
      ).bind(op,payload,Date.now(),owner,revision).run()
    }
  }
}
async function clearWorkspace(req,db,owner){
  if(req.method!=='DELETE'||req.headers.get('x-confirm-clear')!=='clear-my-workspace')return fail(400,'confirmation_required')
  const rev=req.headers.get('x-todoflow-revision')
  if(!rev||!/^\d+$/.test(rev))return fail(400,'revision_required')
  // Keep an empty revision marker to reject delayed writes from other tabs.
  const op=crypto.randomUUID()
  const [changed]=await db.batch([
    Number(rev)===0
      ?db.prepare("INSERT OR IGNORE INTO personal_workspaces(owner,revision,last_op,payload,changed_ms) VALUES (?,1,?,'[]',?)").bind(owner,op,Date.now())
      :db.prepare("UPDATE personal_workspaces SET revision=revision+1,last_op=?,payload='[]',changed_ms=? WHERE owner=? AND revision=?").bind(op,Date.now(),owner,Number(rev)),
    db.prepare('DELETE FROM device_approvals WHERE owner=? AND EXISTS (SELECT 1 FROM personal_workspaces WHERE owner=? AND last_op=?)').bind(owner,owner,op),
    db.prepare('DELETE FROM desktop_devices WHERE owner=? AND EXISTS (SELECT 1 FROM personal_workspaces WHERE owner=? AND last_op=?)').bind(owner,owner,op)
  ])
  return changed.meta.changes===1?reply({ok:true}):fail(409,'stale')
}
async function recorded(req,env,owner,ctx){
 const result=await syncWorkspace(req,store(env.DB,owner))
 if(ctx?.waitUntil){
   const metric=result.status===409?'conflict':!result.ok?'sync_error':req.method==='PUT'?'write':!req.headers.has('x-todoflow-revision')?'open':result.headers.get('x-todoflow-snapshot')==='1'?'pull':null
   if(metric)ctx.waitUntil(Promise.all([count(env.DB,metric),...(result.ok?[accountDay(env.DB,owner)]:[])]).catch(()=>{}))
 }
 return result
}
async function handle(req,env,ctx){
  const url=new URL(req.url)
  const path=url.pathname==='/'?'/index.html':url.pathname
  const auth=req.headers.get('authorization')
  const session=req.headers.get('x-todoflow-session')
  const browser=session?await webOwner(env.DB,session,ctx):null
  if(path==='/v1/auth/usage'&&!auth&&!session&&!req.headers.has('origin'))return ingest(req,env,false)
  if(path==='/v1/download'&&!auth&&!session)return ingest(req,env,true)
  if((path==='/v1/config'||path==='/v1/auth/config')&&req.method==='GET')
    return reply({emailAuth:true,mailCode:mailReady(env),firebase:url.searchParams.has('admin')?config(env):null})
  if(path.startsWith('/v1/')){
    const origin=req.headers.get('origin')
    if((origin&&origin!==url.origin)||req.headers.get('sec-fetch-site')==='cross-site')return fail(403,'cross_origin')
    if(path.startsWith('/v1/auth/')){
      const action=path.slice('/v1/auth/'.length)
      if(['admin','admin-link'].includes(action)){
        const result=await identity(req,env,action,serviceOrigin)
        if(action==='admin'&&result.ok)return reply({snapshot:await result.json(),layout:assets['/ops.html'][1]})
        return result
      }
      if(['email-send','register','login','email-login','email-reset','logout'].includes(action))
        return emailAccess(req,env,action)
      return fail(404,'not_found')
    }
    if(session&&!browser)return fail(401,'session_expired')
    if(auth&&path==='/v1/sync'){
      if(browser||req.headers.has('x-todoflow-space'))return fail(403,'ambiguous_identity')
      const owner=await deviceOwner(env.DB,auth,ctx)
      if(!owner)return fail(401,'unauthorized')
      const result=await recorded(req,env,owner,ctx)
      if(result.ok&&req.method==='GET'&&!req.headers.has('x-todoflow-revision')){
        // Different grants for the same account must reopen its own local drafts.
        const workspace=await digest('todoflow:devices:local:'+owner)
        return reply({...await result.json(),workspace,delta:true})
      }
      return result
    }
    if(!browser)return fail(401,'sign_in_required')
    if(auth||req.headers.get('x-todoflow-space')!==browser)return fail(403,'session_changed')
    if(path==='/v1/sync')return recorded(req,env,browser,ctx)
    if(path==='/v1/devices')return devices(req,env.DB,browser)
    if(path==='/v1/clear')return clearWorkspace(req,env.DB,browser)
    return fail(404,'not_found')
  }
  if(req.method!=='GET'&&req.method!=='HEAD')return fail(405,'method')
  if(path==='/.well-known/assetlinks.json'){
    const fingerprint='8857d4a3dfc810474755de8f77201fa44e960a2a8b9e2c5af0975fcac0d12338'
    return reply([{relation:['delegate_permission/common.handle_all_urls'],target:{
      namespace:'android_app',package_name:'local.todoflow.next',
      sha256_cert_fingerprints:[fingerprint.toUpperCase().match(/../g).join(':')]
    }}])
  }
  if(path==='/privacy'||path==='/index.html'){
    const cfg=url.searchParams.has('admin')?config(env):null
    const csp=cfg?baseHeaders['content-security-policy'].replace("script-src 'self'", "script-src 'self' https://www.gstatic.com https://apis.google.com").replace("connect-src 'self'", "connect-src 'self' https://*.googleapis.com https://apis.google.com https://api.github.com https://"+cfg.authDomain+"; frame-src https://"+cfg.authDomain+" https://accounts.google.com"):baseHeaders['content-security-policy']
    return new Response(req.method==='HEAD'?null:(path==='/privacy'?assets['/login.html'][1].replace('<details id="privacy">','<details open id="privacy">'):assets['/login.html'][1]),{headers:{...baseHeaders,'content-security-policy':csp,'content-type':'text/html; charset=utf-8'}})
  }
  if(path==='/app'){
    return new Response(req.method==='HEAD'?null:assets['/index.html'][1].replace('<html ','<html data-email="true" data-community="true" '),{headers:{...baseHeaders,'content-type':'text/html; charset=utf-8'}})
  }
  if(path==='/ops.html'||path==='/login.html'||path==='/index.html')return fail(404,'not_found')
  if(!Object.hasOwn(assets,path))return fail(404,'not_found')
  const [type,content]=assets[path]
  const data=type==='image/png'?Uint8Array.from(atob(content),ch=>ch.charCodeAt(0)):content
  return new Response(req.method==='HEAD'?null:data,{headers:{...baseHeaders,'content-type':type}})
}
export default {async scheduled(event,env){
 await prune(env.DB)
 await env.DB.prepare('DELETE FROM login_mail_codes WHERE expires_ms<=?').bind(Date.now()).run()
},async fetch(req,env,ctx){
  try{return await handle(req,env,ctx)}catch{return fail(503,'unavailable')}
}}

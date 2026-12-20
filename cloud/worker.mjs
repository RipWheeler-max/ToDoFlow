import {emailAccess,webOwner} from './email.mjs'
// Use only behind Sites' authenticated dispatch. Do not expose a standalone
// HTTP server that forwards client-supplied infrastructure identity headers.
import {syncWorkspace} from '../sync/worker/index.js'
import {assets,publicSite} from './generated/assets.mjs'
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
    db.prepare('DELETE FROM desktop_devices WHERE owner=? AND EXISTS (SELECT 1 FROM personal_workspaces WHERE owner=? AND last_op=?)').bind(owner,owner,op)
  ])
  return changed.meta.changes===1?reply({ok:true}):fail(409,'stale')
}
async function handle(req,env){
  const url=new URL(req.url)
  let path=url.pathname==='/'?'/index.html':url.pathname
  const user=req.headers.get('oai-authenticated-user-id')
  const auth=req.headers.get('authorization')
  const session=publicSite?req.headers.get('x-todoflow-session'):null
  const browser=session?await webOwner(env.DB,session):user?await digest('todoflow:cloud:v1:'+user):null
  if(path.startsWith('/v1/')){
    const origin=req.headers.get('origin')
    if((origin&&origin!==url.origin)||req.headers.get('sec-fetch-site')==='cross-site')return fail(403,'cross_origin')
    if(publicSite&&path.startsWith('/v1/auth/'))return emailAccess(req,env.DB,path.slice('/v1/auth/'.length))
    if(session&&!browser)return fail(401,'session_expired')
    if(publicSite&&auth&&path==='/v1/sync'){
      if(browser||req.headers.has('x-todoflow-space'))return fail(403,'ambiguous_identity')
      const owner=await deviceOwner(env.DB,auth)
      if(!owner)return fail(401,'unauthorized')
      const result=await syncWorkspace(req,store(env.DB,owner))
      if(result.ok&&req.method==='GET'&&!req.headers.has('x-todoflow-revision')){
        // Different grants for the same account must reopen its own local drafts.
        const workspace=await digest('todoflow:devices:local:'+owner)
        return reply({...await result.json(),workspace})
      }
      return result
    }
    if(!browser)return fail(401,'sign_in_required')
    if(auth||req.headers.get('x-todoflow-space')!==browser)return fail(403,'session_changed')
    if(path==='/v1/sync')return syncWorkspace(req,store(env.DB,browser))
    if(publicSite&&path==='/v1/devices')return devices(req,env.DB,browser)
    if(publicSite&&path==='/v1/clear')return clearWorkspace(req,env.DB,browser)
    return fail(404,'not_found')
  }
  if(req.method!=='GET'&&req.method!=='HEAD')return fail(405,'method')
  if(!browser&&!publicSite)return fail(401,'sign_in_required')
  if(publicSite&&path==='/legacy'&&!browser)return Response.redirect(url.origin+'/',302)
  if(publicSite&&(path==='/privacy'||path==='/index.html')){
    return new Response(req.method==='HEAD'?null:(path==='/privacy'?assets['/login.html'][1].replace('<details id="privacy">','<details open id="privacy">'):assets['/login.html'][1]),{headers:{...baseHeaders,'content-type':'text/html; charset=utf-8'}})
  }
  if(publicSite&&path==='/app'){
    return new Response(req.method==='HEAD'?null:assets['/index.html'][1].replace('<html ','<html data-email="true" data-community="true" '),{headers:{...baseHeaders,'content-type':'text/html; charset=utf-8'}})
  }
  if(path==='/legacy'&&publicSite)path='/index.html'
  if(!Object.hasOwn(assets,path))return fail(404,'not_found')
  const [type,content]=assets[path]
  const data=path==='/index.html'?content.replace('<html ','<html data-cloud="'+browser+'" '+(publicSite?'data-community="true" ':'')):
    type==='image/png'?Uint8Array.from(atob(content),ch=>ch.charCodeAt(0)):content
  return new Response(req.method==='HEAD'?null:data,{headers:{...baseHeaders,'content-type':type}})
}
export default {async fetch(req,env){
  try{return await handle(req,env)}catch{return fail(503,'unavailable')}
}}

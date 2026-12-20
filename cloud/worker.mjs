// This entry point runs ONLY behind the private Site's authenticated dispatch.
// Never trust this identity header on an unprotected standalone HTTP server.
import {syncWorkspace} from '../sync/worker/index.js'
import {assets} from './generated/assets.mjs'

const baseHeaders={
  'cache-control':'private, no-store',
  'x-content-type-options':'nosniff',
  'referrer-policy':'no-referrer',
  'content-security-policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; base-uri 'none'; object-src 'none'; form-action 'none'"
}
const fail=(status,error)=>Response.json({error},{status,headers:baseHeaders})
async function spaceFor(user){
  const bytes=new TextEncoder().encode('todoflow:cloud:v1:'+user)
  const digest=await crypto.subtle.digest('SHA-256',bytes)
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')
}
function store(db,owner){
  return {
    read(small){
      const sql=small?'SELECT revision FROM personal_workspaces WHERE owner=?':
        'SELECT revision,last_op,payload FROM personal_workspaces WHERE owner=?'
      return db.prepare(sql).bind(owner).first()
    },
    commit(revision,op,payload){
      // One atomic write, so two devices cannot replace the same revision.
      return db.prepare(
        'INSERT INTO personal_workspaces (owner,revision,last_op,payload,changed_ms) VALUES (?,?,?,?,?) '+
        'ON CONFLICT(owner) DO UPDATE SET revision=excluded.revision,last_op=excluded.last_op,'+
        'payload=excluded.payload,changed_ms=excluded.changed_ms WHERE personal_workspaces.revision=?'
      ).bind(owner,revision+1,op,payload,Date.now(),revision).run()
    }
  }
}
async function handle(req,env){
  const url=new URL(req.url)
  const user=req.headers.get('oai-authenticated-user-id')
  if(!user)return fail(401,'sign_in_required')
  const owner=await spaceFor(user)
  if(url.pathname==='/v1/sync'){
    // A stale tab cannot send an earlier account's edits after a login change.
    if(req.headers.get('x-todoflow-space')!==owner)return fail(403,'session_changed')
    if(req.method==='PUT'){
      const origin=req.headers.get('origin')
      if((origin&&origin!==url.origin)||req.headers.get('sec-fetch-site')==='cross-site')
        return fail(403,'cross_origin')
    }
    return syncWorkspace(req,store(env.DB,owner))
  }
  if(req.method!=='GET'&&req.method!=='HEAD')return fail(405,'method')
  const path=url.pathname==='/'?'/index.html':url.pathname
  if(!Object.hasOwn(assets,path))return fail(404,'not_found')
  const [type,content]=assets[path]
  const data=path==='/index.html'?content.replace('<html ','<html data-cloud="'+owner+'" '):
    type==='image/png'?Uint8Array.from(atob(content),ch=>ch.charCodeAt(0)):content
  return new Response(req.method==='HEAD'?null:data,{headers:{...baseHeaders,'content-type':type}})
}
export default {async fetch(req,env){
  try{return await handle(req,env)}catch{return fail(503,'unavailable')}
}}

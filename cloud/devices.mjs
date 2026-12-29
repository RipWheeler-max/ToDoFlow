// The existing 0.3.0 desktop protocol accepts bearer device keys. These grants
// are scoped to the issuing account and cannot access device administration.
export const fail=(status,error)=>reply({error},status)
export const reply=(data,status=200)=>Response.json(data,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}})
export async function digest(value){
  const bytes=new TextEncoder().encode(value)
  const hash=await crypto.subtle.digest('SHA-256',bytes)
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')
}
const day=86400000
export const sessionTtl=90*day
const renewAfter=15*day
export function touchSession(db,hash,expiresMs,now,ctx){
  if(expiresMs-now>=sessionTtl-renewAfter)return
  const work=db.prepare('UPDATE desktop_devices SET expires_ms=? WHERE digest=? AND expires_ms>?')
    .bind(now+sessionTtl,hash,now).run().catch(()=>{})
  if(ctx?.waitUntil)ctx.waitUntil(work)
}
export async function deviceOwner(db,authorization,ctx){
  const key=/^Bearer (tfd_[A-Za-z0-9_-]{64})$/.exec(authorization)?.[1]
  if(!key)return null
  const hash=await digest(key),now=Date.now()
  const row=await db.prepare('SELECT owner,expires_ms FROM desktop_devices WHERE digest=? AND expires_ms>?').bind(hash,now).first()
  if(!row?.owner)return null
  touchSession(db,hash,row.expires_ms,now,ctx)
  return row.owner
}
export async function devices(req,db,owner){
  const now=Date.now()
  if(req.method==='GET'){
    const {results}=await db.prepare('SELECT device_id AS id,label,expires_ms AS expires FROM desktop_devices WHERE owner=? AND expires_ms>? ORDER BY expires_ms DESC').bind(owner,now).all()
    return reply({devices:results})
  }
  if(req.method!=='POST')return fail(405,'method')
  if(req.headers.get('content-type')!=='application/json')return fail(415,'json_required')
  if(Number(req.headers.get('content-length'))>1024)return fail(413,'too_large')
  const data=await req.json().catch(()=>null)
  if(data?.action==='revoke'&&typeof data.id==='string'){
    const result=await db.prepare('DELETE FROM desktop_devices WHERE owner=? AND device_id=?').bind(owner,data.id).run()
    return result.meta.changes===1?reply({ok:true}):fail(404,'not_found')
  }
  if(data?.action!=='add'||typeof data.label!=='string'||!data.label.trim()||data.label.length>40||/[\u0000-\u001F\u007F]/.test(data.label))return fail(400,'bad_request')
  const key='tfd_'+Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('')
  const id=crypto.randomUUID(),expires=now+sessionTtl
  await db.prepare('DELETE FROM desktop_devices WHERE owner=? AND expires_ms<=?').bind(owner,now).run()
  const result=await db.prepare(
    'INSERT INTO desktop_devices (digest,device_id,owner,label,expires_ms) SELECT ?,?,?,?,? '+
    'WHERE (SELECT count(*) FROM desktop_devices WHERE owner=?)<16'
  ).bind(await digest(key),id,owner,data.label.trim(),expires,owner).run()
  return result.meta.changes===1?reply({id,label:data.label.trim(),key,expires}):fail(409,'device_limit')
}

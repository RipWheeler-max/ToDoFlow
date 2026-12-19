import {DatabaseSync} from 'node:sqlite'
import {mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {createHash,randomBytes,randomUUID,scrypt,timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'
import {database} from './db.mjs'

const derive=promisify(scrypt)
const digest=value=>createHash('sha256').update(value).digest('hex')
const life=7*86400000
const answer=(status,data)=>Response.json(data,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}})
const fail=(status,error)=>answer(status,{error})
const clean=v=>typeof v==='string'?v.trim():''
const expired=()=>fail(401,'session_expired')
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const sessionFields='s.id AS sid,s.account AS uid,a.name AS username,s.label AS device,s.expires'
const identity=row=>({id:row.uid,username:row.username,session:row.sid,device:row.device,expires:row.expires})
const deriveKey=(password,salt)=>derive(password,salt,32,{N:65536,r:8,p:2,maxmem:96*1024*1024})

export function accounts(dir,{register=true,clock=Date.now}={}){
  const users=join(dir,'users')
  mkdirSync(users,{recursive:true,mode:0o700})
  const db=new DatabaseSync(join(dir,'accounts.sqlite'))
  db.exec(`PRAGMA busy_timeout=4000;
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS accounts(
      id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, salt BLOB NOT NULL, verifier BLOB NOT NULL, created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions(
      id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id), digest TEXT NOT NULL UNIQUE, label TEXT NOT NULL,
      created INTEGER NOT NULL, last_seen INTEGER NOT NULL, expires INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS auth_by_account ON sessions(account,expires);`)
  const getSession=db.prepare('SELECT '+sessionFields+' FROM sessions s JOIN accounts a ON a.id=s.account WHERE s.digest=? AND s.expires>?')
  const seen=db.prepare('UPDATE sessions SET last_seen=? WHERE id=? AND last_seen<?')
  const cache=new Map(),limits=new Map()
  const dummy=randomBytes(16)
  let hashing=0
  function limited(key,limit){
    const now=clock()
    let bucket=limits.get(key)
    if(!bucket||bucket.end<=now){
      if(limits.size>=4096){
        for(const [id,b] of limits)if(b.end<=now)limits.delete(id)
        if(limits.size>=4096)return true
      }
      bucket={count:0,end:now+60000}
      limits.set(key,bucket)
    }
    return ++bucket.count>limit
  }
  function lookup(header){
    const token=/^Bearer (tf3_[A-Za-z0-9_-]{43})$/.exec(header||'')?.[1]
    if(!token)return null
    const hash=digest(token), now=clock(), row=getSession.get(hash,now)
    if(!row)return null
    seen.run(now,row.sid,now-60000)
    return {...row,hash}
  }
  function transaction(fn){
    db.exec('BEGIN IMMEDIATE')
    try{const result=fn();db.exec('COMMIT');return result}
    catch(e){db.exec('ROLLBACK');throw e}
  }
  function issue(uid,label){
    const now=clock(),token='tf3_'+randomBytes(32).toString('base64url'),hash=digest(token)
    db.prepare('DELETE FROM sessions WHERE expires<=?').run(now)
    db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?,?,?)').run(randomUUID(),uid,hash,label,now,now,now+life)
    db.prepare('DELETE FROM sessions WHERE account=? AND id NOT IN (SELECT id FROM sessions WHERE account=? ORDER BY created DESC,rowid DESC LIMIT 24)').run(uid,uid)
    return answer(200,{...identity(getSession.get(hash,now)),token})
  }
  async function handle(req,ip){
    const op=new URL(req.url).pathname.slice('/v1/auth/'.length)
    if(!['register','login','me','logout','devices','revoke','password'].includes(op))return fail(404,'not_found')
    const read=op==='me'||op==='devices'
    if(req.method!==(read?'GET':'POST'))return fail(405,'method')
    const signing=op==='register'||op==='login'
    const header=req.headers.get('authorization')
    const current=signing?null:lookup(header)
    if(!signing&&!current)return expired()
    if(op==='me')return answer(200,identity(current))
    if(op==='devices'){
      const rows=db.prepare('SELECT id,label,created,last_seen AS lastSeen,expires FROM sessions WHERE account=? AND expires>? ORDER BY last_seen DESC').all(current.uid,clock())
      return answer(200,{devices:rows.map(r=>({...r,current:r.id===current.sid}))})
    }
    if(req.headers.get('content-type')?.split(';')[0].trim()!=='application/json')return fail(415,'json_required')
    let data
    try{data=await req.json()}catch{return fail(400,'invalid_json')}
    if(!data||typeof data!=='object'||Array.isArray(data))return fail(400,'bad_request')
    if(op==='logout'||op==='revoke'){
      const sid=op==='logout'?current.sid:data.id
      if(typeof sid!=='string'||!uuid.test(sid))return fail(400,'invalid_device')
      const result=db.prepare('DELETE FROM sessions WHERE id=? AND account=?').run(sid,current.uid)
      return result.changes?answer(200,{ok:true}):fail(404,'unknown_device')
    }
    if(op==='register'&&!register)return fail(403,'registration_disabled')
    const username=current?.username||clean(data.username).normalize('NFKC').toLowerCase()
    if(!/^[\p{L}\p{N}_.-]{3,40}$/u.test(username))return fail(400,'invalid_name')
    const device=clean(data.device)||'浏览器'
    if(device.length>64||/[\x00-\x1f\x7f]/.test(device))return fail(400,'invalid_device')
    const validPassword=p=>typeof p==='string'&&Array.from(p).length>=12&&Array.from(p).length<=128&&p.trim().length>=8
    if(!validPassword(data.password)||(op==='password'&&!validPassword(data.next)))return fail(400,'invalid_password')
    if(limited('ip:'+ip,30)||limited('name:'+username,10)||hashing>=2)return fail(429,'later')
    hashing++
    try{
      const find=db.prepare('SELECT id,salt,verifier FROM accounts WHERE name=?')
      const account=find.get(username)
      if(op==='register'){
        const salt=randomBytes(16),key=await deriveKey(data.password,salt),uid=randomUUID()
        return transaction(()=>{
          const result=db.prepare('INSERT INTO accounts VALUES (?,?,?,?,?) ON CONFLICT(name) DO NOTHING').run(uid,username,salt,key,clock())
          return result.changes?issue(uid,device):fail(409,'name_taken')
        })
      }
      const key=await deriveKey(data.password,account?.salt||dummy)
      if(!account||!timingSafeEqual(account.verifier,key))return fail(401,'invalid_login')
      const salt=op==='password'?randomBytes(16):null
      const next=salt?await deriveKey(data.next,salt):null
      return transaction(()=>{
        const row=find.get(username)
        if(!row||!timingSafeEqual(row.verifier,key))return fail(401,'invalid_login')
        if(op==='login')return issue(row.id,device)
        if(!lookup(header))return expired()
        db.prepare('UPDATE accounts SET salt=?,verifier=? WHERE id=?').run(salt,next,row.id)
        db.prepare('DELETE FROM sessions WHERE account=?').run(row.id)
        return answer(200,{ok:true})
      })
    }finally{hashing--}
  }
  // The authenticated session alone selects the database. Never accept a user ID from the request.
  function lease(header){
    const row=lookup(header)
    if(!row||!uuid.test(row.uid))return null
    let entry=cache.get(row.uid)
    if(!entry){
      entry={db:database(join(users,row.uid+'.sqlite')),refs:0}
      cache.set(row.uid,entry)
    }
    entry.refs++
    return {env:{DB:entry.db,hasDevice:hash=>hash===row.hash&&!!lookup(header)},release(){
      entry.refs--
      if(cache.size>16)for(const [key,e] of cache)if(!e.refs){e.db.close();cache.delete(key);break}
    }}
  }
  return {handle,lease,close(){for(const e of cache.values())e.db.close();db.close()}}
}

import {DatabaseSync} from 'node:sqlite'
import {createHash,randomBytes,randomUUID} from 'node:crypto'
import {mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'

export const dataDir=(preview=false)=>resolve((preview?process.env.TODOFLOW_PREVIEW_DATA:process.env.TODOFLOW_NEXT_DATA)||
  fileURLToPath(new URL(preview?'../../.runtime':'../../.runtime-server',import.meta.url)))
export function registry(dir){
  mkdirSync(dir,{recursive:true,mode:0o700})
  const db=new DatabaseSync(resolve(dir,'devices.sqlite'))
  db.exec(`PRAGMA busy_timeout=4000;
    CREATE TABLE IF NOT EXISTS devices(id TEXT PRIMARY KEY,label TEXT NOT NULL UNIQUE,digest TEXT NOT NULL UNIQUE,created INTEGER NOT NULL)`)
  const allowed=db.prepare('SELECT 1 FROM devices WHERE digest=?')
  return {
    add(name){
      const label=name?.trim()
      if(!label||label.length>80||/[\x00-\x1f\x7f]/.test(label))throw Error('请提供不超过 80 字的设备名')
      const token=randomBytes(32).toString('base64url'),id=randomUUID()
      const digest=createHash('sha256').update(token).digest('hex')
      db.prepare('INSERT INTO devices VALUES(?,?,?,?)').run(id,label,digest,Date.now())
      return {id,label,token}
    },
    list:()=>db.prepare('SELECT id,label,created FROM devices ORDER BY created').all(),
    has:digest=>!!allowed.get(digest),
    revoke:id=>db.prepare('DELETE FROM devices WHERE id=?').run(id).changes===1,
    close:()=>db.close()
  }
}
if(import.meta.main){
  const store=registry(dataDir())
  try{
    const [op,arg]=process.argv.slice(2)
    if(op==='add'){
      const {id,token}=store.add(arg)
      console.log('设备 ID',id)
      console.log('设备密钥仅显示这一次，请妥善保管')
      console.log(token)
    }else if(op==='list')console.table(store.list().map(t=>({...t,created:new Date(t.created).toISOString()})))
    else if(op==='revoke'){
      if(!arg||!store.revoke(arg))throw Error('设备 ID 不存在')
      console.log('该设备的后续请求已被停用')
    }else throw Error('请使用 add 设备名、list 或 revoke 设备ID')
  }catch(e){console.error(e.code==='ERR_SQLITE_ERROR'?'请确认设备名未被占用且数据库可写':e.message);process.exitCode=1}
  finally{store.close()}
}

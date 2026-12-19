import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {request} from 'node:https'
import {randomUUID} from 'node:crypto'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {host} from '../../sync/local/host.mjs'
import {make} from '../src/model.ts'
import {changeBody} from '../src/compat/workspace.ts'

test('HTTPS 账号服务校验证书，关停注册后原账号仍可在四个会话间双向同步',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'tf-auth-tls-'))
  const cert=join(dir,'server.pem'),key=join(dir,'private.pem')
  let server,origin
  async function stop(){
    if(server?.listening){server.close();await once(server,'close')}
  }
  t.after(async()=>{await stop();rmSync(dir,{recursive:true,force:true})})
  const result=spawnSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1',
    '-keyout',key,'-out',cert,'-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1'])
  if(result.error?.code==='ENOENT'||/unknown option/i.test(result.stderr?.toString()))return t.skip('需要支持 -addext 的 OpenSSL')
  assert.equal(result.status,0)
  const ca=readFileSync(cert)
  async function start(register){
    server=host(dir,0,false,{cert,key,register})
    await once(server,'listening')
    origin='https://127.0.0.1:'+server.address().port
  }
  function send(path,body,token,trusted=true){
    const headers={'content-type':'application/json',origin}
    if(token)headers.authorization='Bearer '+token
    return new Promise((resolve,reject)=>{
      const req=request(origin+'/v1/'+path,{ca:trusted?ca:[],agent:false,headers,
        method:body===undefined?'GET':path==='sync'?'PUT':'POST',signal:AbortSignal.timeout(8000)},res=>{
        let data=''
        res.setEncoding('utf8')
        res.on('data',chunk=>{data+=chunk})
        res.on('end',()=>{try{resolve({status:res.statusCode,...JSON.parse(data)})}catch(e){reject(e)}})
        res.on('error',reject)
      })
      req.on('error',reject)
      req.end(body===undefined?undefined:JSON.stringify(body))
    })
  }
  const user={username:'体验账号',password:randomUUID()}
  await start(true)
  await assert.rejects(send('sync',undefined,null,false),/certificate/i)
  const mac=await send('auth/register',{...user,device:'Mac'})
  assert.equal(mac.status,200)
  await stop()
  await start(false)
  assert.equal((await send('auth/register',{...user,username:'第二账号'})).status,403)
  const sessions=[mac]
  for(const device of ['Windows','iOS','Android']){
    const peer=await send('auth/login',{...user,device})
    assert.equal(peer.id,mac.id)
    sessions.push(peer)
  }
  const items=[]
  for(const [index,session] of sessions.entries()){
    const before=await send('sync',undefined,session.token)
    assert.deepEqual(before.items,items)
    items.push(make(session.device,null,{rank:index}))
    const payload=JSON.parse(changeBody(items,before.revision,randomUUID()))
    assert.equal((await send('sync',payload,session.token)).revision,index+1)
  }
  for(const s of sessions)assert.deepEqual((await send('sync',undefined,s.token)).items,items)
})

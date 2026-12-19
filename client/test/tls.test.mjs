import {test} from 'node:test'
import {get} from 'node:https'
import {spawnSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {host} from '../../sync/local/host.mjs'
import {registry} from '../../sync/local/devices.mjs'

test('HTTPS 入口验证证书和设备密钥，拒绝明文与预览凭据',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'tf-https-'))
  const cert=join(dir,'server.pem'),key=join(dir,'private.pem')
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const result=spawnSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1',
    '-keyout',key,'-out',cert,'-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1'])
  if(result.error?.code==='ENOENT'||/unknown option/i.test(result.stderr?.toString()))return t.skip('需要支持 -addext 的 OpenSSL')
  assert.equal(result.status,0)
  const store=registry(dir),client=store.add('test phone')
  store.close()
  const server=host(dir,0,false,{cert,key})
  await once(server,'listening')
  const endpoint='https://127.0.0.1:'+server.address().port
  try {
    function read(path,headers){
      return new Promise((resolve,reject)=>{
        get(endpoint+path,{ca:readFileSync(cert),headers,agent:false},r=>{
          r.resume();r.on('end',()=>resolve(r.statusCode))
        }).on('error',reject)
      })
    }
    assert.equal(await read('/v1/sync',{'x-todoflow':'local'}),401)
    assert.equal(await read('/v1/sync',{authorization:'Bearer '+client.token}),200)
    await assert.rejects(fetch(endpoint.replace('https:','http:')+'/v1/sync',{signal:AbortSignal.timeout(3000)}))
  }finally{server.close();await once(server,'close')}
})

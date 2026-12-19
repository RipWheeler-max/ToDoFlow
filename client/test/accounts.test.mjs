import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import {host} from '../../sync/local/host.mjs'
import {make,change} from '../src/model.ts'
import {changeBody} from '../src/compat/workspace.ts'
import {combine} from '../src/merge.ts'
async function service(t,options={}){
  const dir=mkdtempSync(join(tmpdir(),'tf-accounts-'))
  let server,origin
  const stop=async()=>{if(server){server.close();await once(server,'close');server=null}}
  t.after(async()=>{await stop();rmSync(dir,{recursive:true,force:true})})
  const restart=async()=>{
    await stop()
    server=host(dir,0,false,options);await once(server,'listening')
    origin='http://127.0.0.1:'+server.address().port
  }
  await restart()
  async function send(path,token,payload,headers={}){
    const h={'content-type':'application/json',...headers}
    if(token)h.authorization='Bearer '+token
    const res=await fetch(origin+'/v1/'+path,{headers:h,method:payload===undefined?'GET':path==='sync'?'PUT':'POST',
      body:payload===undefined?undefined:JSON.stringify(payload),signal:AbortSignal.timeout(10000)})
    return {status:res.status,...await res.json().catch(()=>({}))}
  }
  const user={username:'项目体验者',password:randomUUID(),device:'Mac'}
  const register=(params=user)=>send('auth/register',null,params)
  const login=(device)=>send('auth/login',null,{...user,device})
  const write=(token,rev,items)=>send('sync',token,JSON.parse(changeBody(items,rev,randomUUID())))
  return {send,register,login,write,user,restart,dir}
}
test('四个账号会话共享进度，跨进程重启保留会话和清单，访客与其他账号隔离',async t=>{
  const {send,register,login,write,user,restart,dir}=await service(t)
  const primary=await register()
  assert.equal(primary.status,200)
  const peers=[primary]
  for(const name of ['Windows','Android','iPhone'])peers.push(await login(name))
  assert.equal(new Set(peers.map(p=>p.token)).size,4)
  assert.ok(peers.every(p=>p.id===primary.id))
  const a=make('电脑'),b=make('手机',null,{rank:1})
  const list=[a,b]
  assert.equal((await write(primary.token,0,list)).revision,1)
  const one=await send('sync',peers[1].token),two=await send('sync',peers[2].token)
  assert.deepEqual(one.items,list);assert.deepEqual(two.items,list)
  const left=change(one.items,{kind:'toggle',id:a.id})
  const right=change(two.items,{kind:'edit',id:b.id,patch:{note:'手机端修改'}})
  assert.equal((await write(peers[1].token,1,left)).status,200)
  assert.equal((await write(peers[2].token,1,right)).status,409)
  const current=await send('sync',peers[2].token)
  assert.equal((await write(peers[2].token,current.revision,combine(list,right,current.items))).revision,3)
  await restart()
  const saved=await send('sync',peers[3].token)
  assert.equal(saved.revision,3);assert.equal(saved.items[0].done,true);assert.equal(saved.items[1].note,'手机端修改')
  const other=await register({...user,username:'另一账号'})
  assert.notEqual(primary.id,other.id)
  assert.deepEqual((await send('sync',other.token,undefined,{'x-account-id':primary.id})).items,[])
  assert.equal((await write(other.token,0,[make('另一账号的私有项目')])).revision,1)
  assert.deepEqual(await send('sync',primary.token),saved)
  assert.deepEqual((await send('sync',readFileSync(join(dir,'device.key'),'utf8'))).items,[])
  const file=readFileSync(join(dir,'accounts.sqlite'))
  assert.ok(!file.includes(user.password)&&!file.includes(primary.token))
})
test('设备会话可查看、单独移除和退出，不能移除他人会话',async t=>{
  const {register,login,user,send}=await service(t)
  const a=await register(),b=await login('iOS'),c=await register({...user,username:'Other'})
  const list=await send('auth/devices',a.token)
  assert.equal(list.devices.length,2)
  assert.equal(list.devices.find(s=>s.current).id,a.session)
  assert.equal(JSON.stringify(list).includes(b.token),false)
  assert.equal((await send('auth/revoke',c.token,{id:b.session})).status,404)
  assert.equal((await send('auth/me',b.token)).status,200)
  assert.equal((await send('auth/revoke',a.token,{id:b.session})).status,200)
  assert.equal((await send('auth/me',b.token)).status,401)
  assert.equal((await send('sync',b.token)).status,401)
  assert.equal((await send('auth/logout',a.token,{})).status,200)
  assert.equal((await send('sync',a.token)).status,401)
  assert.equal((await send('sync',c.token)).status,200)
})
test('改密使全端退出，新密码可登录，旧密码错误且过期会话无权读写',async t=>{
  let now=Date.now()
  const {register,login,send,user,write}=await service(t,{clock:()=>now})
  const a=await register(),b=await login('Windows'),next=randomUUID()
  assert.equal((await send('auth/password',a.token,{password:randomUUID(),next})).status,401)
  assert.equal((await send('auth/password',a.token,{password:user.password,next})).status,200)
  assert.equal((await send('sync',a.token)).status,401)
  assert.equal((await write(b.token,0,[make('无效写入')])).status,401)
  assert.equal((await login('Windows')).status,401)
  const c=await send('auth/login',null,{...user,password:next})
  assert.equal(c.status,200);assert.equal(c.id,a.id)
  now+=8*86400000
  assert.equal((await send('sync',c.token)).status,401)
  assert.equal((await write(c.token,0,[])).status,401)
})
test('校验用户名、注册开关、口令长度、重名、跨站请求和暴力重试限制',async t=>{
  const {register,send,user}=await service(t)
  assert.equal((await register({...user,username:'../'})).status,400)
  assert.equal((await register({...user,password:'short'})).status,400)
  assert.equal((await send('auth/login',null,user,{origin:'https://test.invalid'})).status,403)
  assert.equal((await register({...user,username:'Desk123'})).status,200)
  assert.equal((await register({...user,username:'dESk123'})).status,409)
  for(let i=0;i<8;i++)assert.equal((await send('auth/login',null,{username:'desk123',password:randomUUID()})).status,401)
  assert.equal((await send('auth/login',null,{username:'desk123',password:randomUUID()})).status,429)
  const locked=await service(t,{register:false})
  assert.equal((await locked.register()).status,403)
})

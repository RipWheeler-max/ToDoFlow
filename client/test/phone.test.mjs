import test from 'node:test'
import assert from 'node:assert/strict'
import {randomId} from '../src/compat/webview.ts'
import {emailCredential} from '../src/email.mjs'
import {make,change} from '../src/model.ts'

test('旧版 WebView 生成的标识可创建项目，不与其他任务冲突',()=>{
 const ids=new Set(Array.from({length:1000},randomId))
 assert.equal(ids.size,1000)
 for(const id of ids)assert.match(id,/^[0-9a-f]{8}-(?:[0-9a-f]{4}-)4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
 const row={...make('手机项目',null),id:randomId()}
 assert.equal(change([],{kind:'create',rows:[row]})[0].id,row.id)
})
test('常用邮箱和企业域名均可作登录名，地址前后空格不改变账号',async()=>{
 const pwd='test-'+randomId()
 for(const email of ['example@qq.com','name@163.com','name+ab@gmail.com','ops@it.example.test']){
   const a=await emailCredential(email,pwd)
   assert.equal(a.email,email)
   assert.deepEqual(a,await emailCredential(' '+email.toUpperCase()+' ',pwd))
 }
})

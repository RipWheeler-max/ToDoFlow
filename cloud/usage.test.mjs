import {test} from 'node:test'
import assert from 'node:assert/strict'
import {providerUsage} from './identity.mjs'

const time=Date.parse('2026-12-23T00:04:02.000Z')
const env={CF_ACCOUNT:'a'.repeat(32),CF_ANALYTICS_TOKEN:'test-only'}
const result=(account,errors=[])=>Response.json({data:{viewer:{accounts:[account]}},errors})

test('未配置账号或只读权限时不启动用量查询',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async()=>{throw Error('unexpected request')})
  for(const cfg of [{},{CF_ACCOUNT:env.CF_ACCOUNT},{CF_ANALYTICS_TOKEN:'test'}]){
    assert.equal(await providerUsage(cfg,time),null)
  }
  assert.equal(fetch.mock.callCount(),0)
})

test('用量按 UTC 当天和指定账号汇总，令牌只发往 Cloudflare 请求头',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async()=>result({
    workersInvocationsAdaptive:[{sum:{requests:82000,errors:0}}],
    d1AnalyticsAdaptiveGroups:[{sum:{rowsRead:2700000,rowsWritten:43}}]
  }))
  const usage=await providerUsage(env,time)
  assert.deepEqual(usage,{requests:82000,errors:0,reads:2700000,writes:43})
  assert.equal(fetch.mock.callCount(),1)
  const [url,options]=fetch.mock.calls[0].arguments
  assert.equal(url,'https://api.cloudflare.com/client/v4/graphql')
  assert.equal(options.method,'POST')
  assert.equal(options.redirect,'manual')
  assert.equal(options.headers.Authorization,'Bearer '+env.CF_ANALYTICS_TOKEN)
  assert.ok(!options.body.includes(env.CF_ANALYTICS_TOKEN))
  const {query,variables}=JSON.parse(options.body)
  assert.deepEqual(variables,{account:env.CF_ACCOUNT,start:'2026-12-23T00:00:00Z',end:new Date(time).toISOString(),date:'2026-12-23'})
  assert.match(query,/accountTag:\s*\$account/)
  assert.match(query,/datetime_geq:\s*\$start,\s*datetime_leq:\s*\$end/)
  assert.match(query,/date_geq:\s*\$date,\s*date_leq:\s*\$date/)
})

test('权限不足、跳转、限流和报表缺项不能当作用量为零',async t=>{
  const queue=[
    new Response(null,{status:302}),new Response(null,{status:403}),new Response(null,{status:429}),
    result({workersInvocationsAdaptive:[{sum:{requests:0}}]},[{message:'no access'}]),
    result({workersInvocationsAdaptive:[],d1AnalyticsAdaptiveGroups:[{sum:{rowsRead:0}}]})
  ]
  t.mock.method(globalThis,'fetch',async()=>queue.shift())
  for(let i=0;i<4;i++)assert.equal(await providerUsage(env,time),null)
  assert.deepEqual(await providerUsage(env,time),{requests:null,errors:null,reads:0,writes:null})
})

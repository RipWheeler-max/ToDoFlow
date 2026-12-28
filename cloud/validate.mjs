import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import worker from '../dist/server/index.js'
assert.equal(typeof worker.fetch,'function')
assert.match(readFileSync('dist/drizzle/0000_cloud.sql','utf8'),/personal_workspaces/)
assert.equal((await worker.fetch(new Request('https://test.invalid/v1/sync'),{})).status,401)
const html=await worker.fetch(new Request('https://test.invalid/',{headers:{'oai-authenticated-user-id':'local-test'}}),{})
const body=await html.text()
if(body.includes('id="emailLogin"')){
 assert.match(readFileSync('dist/drizzle/0002_email.sql','utf8'),/email_accounts/)
 assert.match(body,/邮箱登录/)
 assert.match(readFileSync('dist/drizzle/0003_insights.sql','utf8'),/identity_links/)
 assert.match(readFileSync('dist/drizzle/0004_owner.sql','utf8'),/report_owner/)
 assert.match(readFileSync('dist/drizzle/0005_android.sql','utf8'),/android_profile/)
}else assert.match(body,/data-cloud="[a-f0-9]{64}"/)
console.log('Community client and Worker verified')

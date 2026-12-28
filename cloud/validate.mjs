import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import worker from '../dist/server/index.js'
assert.equal(typeof worker.fetch,'function')
assert.match(readFileSync('dist/drizzle/0000_cloud.sql','utf8'),/personal_workspaces/)
assert.match(readFileSync('dist/drizzle/0002_email.sql','utf8'),/email_accounts/)
assert.match(readFileSync('dist/drizzle/0006_mail_codes.sql','utf8'),/login_mail_codes/)
assert.equal((await worker.fetch(new Request('https://test.invalid/v1/sync'),{})).status,401)
const html=await worker.fetch(new Request('https://test.invalid/'),{})
const body=await html.text()
assert.match(body,/id="emailLogin"/)
assert.match(body,/邮箱登录/)
assert.match(body,/邮箱注册/)
console.log('Cloud client and Worker verified')

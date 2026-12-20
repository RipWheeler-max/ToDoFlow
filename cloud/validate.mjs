import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import worker from '../dist/server/index.js'
assert.equal(typeof worker.fetch,'function')
assert.match(readFileSync('dist/drizzle/0000_cloud.sql','utf8'),/personal_workspaces/)
assert.equal((await worker.fetch(new Request('https://test.invalid/v1/sync'),{})).status,401)
const html=await worker.fetch(new Request('https://test.invalid/',{headers:{'oai-authenticated-user-id':'local-test'}}),{})
assert.match(await html.text(),/data-cloud="[a-f0-9]{64}"/)
console.log('Private client and Worker verified')

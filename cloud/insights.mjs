import {digest,fail,reply} from './devices.mjs'
const dayMs=86400000
export const day=(ms=Date.now())=>new Date(ms).toISOString().slice(0,10)
const semver=/^(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})$/
const channels=['macOS','Windows','Android']
export const count=(db,metric,p='',v='')=>db.prepare(
 'INSERT INTO daily_counts(day,metric,platform,version,total) VALUES(?,?,?,?,1) ON CONFLICT(day,metric,platform,version) DO UPDATE SET total=total+1'
).bind(day(),metric,p,v).run()
export async function accountDay(db,owner){
 const key=await digest('tf:usage:account:v1:'+owner)
 // Most sync requests are idle polling. Only record actual reads of a snapshot or a commit.
 return db.prepare('INSERT OR IGNORE INTO account_days VALUES(?,?)').bind(day(),key).run()
}
export async function ingest(req,env,click){
 if(req.method!=='POST')return fail(405,'method')
 if(click&&req.headers.get('origin')!==(env.DOWNLOAD_ORIGIN||'https://todoflow-next.teal-quail-5634.chatgpt.site'))return fail(403,'origin')
 if(!click&&!req.headers.get('content-type')?.startsWith('application/json'))return fail(415,'type')
 if(Number(req.headers.get('content-length'))>384)return fail(413,'size')
 const raw=await req.text()
 if(raw.length>384)return fail(413,'size')
 let data
 try{data=JSON.parse(raw)}catch{return fail(400,'format')}
 if(!data||typeof data!=='object'||Array.isArray(data))return fail(400,'format')
 const {version:v,platform:p,installation:id}=data
 if(!channels.includes(p)||typeof v!=='string'||!semver.test(v)||Object.keys(data).sort().join()!==(click?'platform,version':'installation,platform,version'))return fail(400,'fields')
 if(!click&&(typeof id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)))return fail(400,'format')
 const db=env.DB,now=Date.now()
 if(env.EVENT_LIMITER&&!(await env.EVENT_LIMITER.limit({key:req.headers.get('cf-connecting-ip')||'anon'})).success)return fail(429,'later')
 if(click){
   await count(db,'download_click',p,v)
 }else{
   const key=await digest('tf:installation:v1:'+p+':'+id)
   // One latest version per installation per UTC day. A same-version retry cannot invent an upgrade.
   await db.prepare(`INSERT INTO activity_days(day,installation,platform,version,previous,seen_ms)
     VALUES(?,?,?,?,(SELECT version FROM activity_days WHERE installation=? ORDER BY day DESC LIMIT 1),?)
     ON CONFLICT(day,installation) DO UPDATE SET
       previous=CASE WHEN version<>excluded.version THEN version ELSE previous END,
       version=excluded.version,seen_ms=excluded.seen_ms WHERE excluded.seen_ms>=seen_ms AND version<>excluded.version`)
     .bind(day(now),key,p,v,key,now).run()
 }
 return reply({ok:true})
}
export async function prune(db,now=Date.now()){
 for(const table of ['activity_days','account_days','daily_counts'])
  await db.prepare('DELETE FROM '+table+' WHERE rowid IN (SELECT rowid FROM '+table+' WHERE day<? LIMIT 2000)').bind(day(now-179*dayMs)).run()
 await db.prepare('DELETE FROM login_limits WHERE ends_ms<=?').bind(now).run()
 await db.prepare('DELETE FROM report_links WHERE expires_ms<=?').bind(now).run()
 await db.prepare('DELETE FROM device_approvals WHERE expires_ms<=?').bind(now).run()
 await db.prepare('DELETE FROM desktop_devices WHERE expires_ms<=?').bind(now).run()
}
const nextVersion=(a,b)=>a.split('.').reduce((d,x,i)=>d||Number(x)-Number(b.split('.')[i]),0)>0
export async function report(db,days=30,now=Date.now()){
 if(![7,30,90].includes(days))throw Error('range')
 const from=day(now-(days-1)*dayMs),until=day(now)
 const all=async(sql,...args)=>(await db.prepare(sql).bind(...args).all()).results
 const one=async(sql,...args)=>(await db.prepare(sql).bind(...args).first()).n
 const daily=await all('SELECT day,count(*) n FROM activity_days WHERE day BETWEEN ? AND ? GROUP BY day',from,until)
 const accounts=await all('SELECT day,count(*) n FROM account_days WHERE day BETWEEN ? AND ? GROUP BY day',from,until)
 const versions=await all(`WITH recent AS (SELECT platform,version,row_number() OVER (PARTITION BY installation ORDER BY day DESC) pos FROM activity_days WHERE day BETWEEN ? AND ?)
  SELECT version,platform,count(*) n FROM recent WHERE pos=1 GROUP BY version,platform ORDER BY n DESC`,from,until)
 const changes=await all(`SELECT platform,previous,version,count(distinct installation) n FROM activity_days
  WHERE day BETWEEN ? AND ? AND previous IS NOT NULL AND version<>previous GROUP BY platform,previous,version ORDER BY n DESC`,from,until)
 for(const c of changes)c.direction=nextVersion(c.version,c.previous)?'升级':'回退'
 const upgrades=await one(`SELECT count(distinct installation) n FROM activity_days WHERE day BETWEEN ? AND ? AND previous IS NOT NULL AND
 (CAST(json_extract('['||replace(version,'.',',')||']','$[0]') AS INTEGER),
 json_extract('['||replace(version,'.',',')||']','$[1]'),json_extract('['||replace(version,'.',',')||']','$[2]')) >
 (json_extract('['||replace(previous,'.',',')||']','$[0]'),json_extract('['||replace(previous,'.',',')||']','$[1]'),json_extract('['||replace(previous,'.',',')||']','$[2]'))`,from,until)
 const metrics=await all('SELECT day,metric,platform,version,total FROM daily_counts WHERE day BETWEEN ? AND ? ORDER BY day',from,until)
 const retention=await all(`WITH cohort AS (SELECT installation,min(day) first FROM activity_days GROUP BY installation HAVING min(day) BETWEEN ? AND ?)
  SELECT first,count(*) n,sum(EXISTS(SELECT 1 FROM activity_days a WHERE a.installation=c.installation AND day=date(first,'+1 day'))) d1,
  sum(EXISTS(SELECT 1 FROM activity_days a WHERE a.installation=c.installation AND day=date(first,'+7 days'))) d7,
  sum(EXISTS(SELECT 1 FROM activity_days a WHERE a.installation=c.installation AND day=date(first,'+30 days'))) d30 FROM cohort c GROUP BY first ORDER BY first DESC`,from,until)
 const active=await one('SELECT count(distinct subject) n FROM account_days WHERE day BETWEEN ? AND ?',from,until)
 const totals=await db.prepare(`SELECT (SELECT count(*) FROM identity_links) verified,(SELECT count(*) FROM email_accounts) legacy,(SELECT count(*) FROM personal_workspaces) spaces,(SELECT count(*) FROM desktop_devices WHERE expires_ms>?) grants`).bind(now).all()
 const bytes=totals.meta?.size_after
 const databaseMB=Number.isFinite(bytes)?Math.ceil(bytes/10000)/100:null
 return {days,from,until,daily,accounts,active,versions,upgrades,changes,metrics,retention,total:totals.results[0],databaseMB}
}

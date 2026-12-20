// Build a dedicated browser client without altering desktop / Android release assets.
import {readFileSync,writeFileSync,readdirSync,mkdirSync,copyFileSync} from 'node:fs'
import {join,resolve,extname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
const cloud=fileURLToPath(new URL('.',import.meta.url))
const client=resolve(cloud,'../client')
const out=join(cloud,'generated')
const web=join(out,'client')
const run=(bin,args)=>execFileSync(join(client,'node_modules/.bin',bin),args,{cwd:client,stdio:'inherit'})
run('tsc',['--noEmit'])
run('vite',['build','--outDir',web,'--emptyOutDir'])
const mime={'.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.html':'text/html; charset=utf-8','.png':'image/png','.webmanifest':'application/manifest+json'}
const publicSite=process.argv.includes('--community')
const checkoutArg=process.argv.slice(2).find(arg=>arg!=='--community')
const assets={}
if(publicSite)assets['/login.html']=['text/html; charset=utf-8',readFileSync(join(cloud,'login.html'),'utf8')]
if(publicSite){
  assets['/login.js']=['text/javascript; charset=utf-8',readFileSync(join(cloud,'login.js'),'utf8')]
  assets['/email.mjs']=['text/javascript; charset=utf-8',readFileSync(join(client,'src/email.mjs'),'utf8')]
}
for(const f of ['index.html','icon.png','icon-512.png','manifest.webmanifest',...readdirSync(join(web,'assets')).map(f=>'assets/'+f)]){
  const type=mime[extname(f)]
  assert(type)
  let data=readFileSync(join(web,f),type==='image/png'?'base64':'utf8')
  if(f==='index.html'){
    assert(data.includes('<html '))
    data=data.replace('<title>ToDoFlow Next</title>',publicSite?'<title>ToDoFlow · 我的云清单</title>':'<title>ToDoFlow · 私人清单</title>')
  }
  assets['/'+f]=[type,data]
}
writeFileSync(join(out,'assets.mjs'),'export const publicSite='+publicSite+';export const assets='+JSON.stringify(assets))
run('vite',['build','--ssr',join(cloud,'worker.mjs'),'--outDir',join(out,'server'),'--emptyOutDir'])
const server=join(out,'server')
const generated=readdirSync(server).filter(file=>file.endsWith('.js')||file.endsWith('.mjs'))
assert.equal(generated.length,1)
const worker=join(server,generated[0])
const source=readFileSync(worker,'utf8')
assert(!source.includes('process.env')&&!source.includes('file:///')&&!source.includes('/Users/'))
assert(source.includes('data-cloud=')&&source.includes('oai-authenticated-user-id'))
if(checkoutArg){
  const checkout=resolve(checkoutArg)
  const manifest=join(checkout,'.openai/hosting.json')
  const cfg=JSON.parse(readFileSync(manifest))
  const expected=publicSite?{project_id:process.env.TODOFLOW_COMMUNITY_PROJECT}:JSON.parse(readFileSync(join(cloud,'../sync/.openai/hosting.json')))
  assert(cfg.project_id&&cfg.project_id===expected.project_id&&!cfg.static&&cfg.d1==='DB')
  for(const dir of ['worker','drizzle','scripts'])mkdirSync(join(checkout,dir),{recursive:true})
  copyFileSync(worker,join(checkout,'worker/index.js'))
  for(const name of readdirSync(join(cloud,'drizzle')))copyFileSync(join(cloud,'drizzle',name),join(checkout,'drizzle',name))
  copyFileSync(join(cloud,'build.sh'),join(checkout,'scripts/build.sh'))
  copyFileSync(join(cloud,'validate.mjs'),join(checkout,'scripts/validate.mjs'))
  writeFileSync(join(checkout,'.gitignore'),'dist/\n*.sqlite*\n.env*\n*.log\n')
  writeFileSync(join(checkout,'package.json'),JSON.stringify({private:true,type:'module'}))
}

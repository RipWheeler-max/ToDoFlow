import {createServer} from 'node:http'
import {createServer as createSecureServer} from 'node:https'
import {registry,dataDir} from './devices.mjs'
import {createHash,randomBytes} from 'node:crypto'
import {readFileSync,existsSync,mkdirSync,writeFileSync,statSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {resolve,extname} from 'node:path'
import {database} from './db.mjs'
import {accounts} from './accounts.mjs'
import worker from '../worker/index.js'

const dist=fileURLToPath(new URL('../../client/dist/',import.meta.url))
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.webmanifest':'application/manifest+json'}
export function host(dir,port=17832,preview=false,options={}){
  const bind=options.bind||'127.0.0.1'
  const tls=options.cert&&options.key
  if(!!options.cert!==!!options.key)throw Error('请同时提供 TLS 证书和私钥')
  if(preview&&(tls||bind!=='127.0.0.1'))throw Error('预览服务仅限本机')
  if(bind!=='127.0.0.1'&&!tls)throw Error('在其他网络地址监听前须启用 HTTPS')
  const create=tls?fn=>createSecureServer({cert:readFileSync(options.cert),key:readFileSync(options.key),minVersion:'TLSv1.2'},fn):createServer
  mkdirSync(dir,{recursive:true,mode:0o700})
  const key=resolve(dir,'device.key')
  if(!existsSync(key))writeFileSync(key,randomBytes(32).toString('base64url'),{mode:0o600,flag:'wx'})
  const token=readFileSync(key,'utf8').trim()
  if(!/^[A-Za-z0-9_-]{43,128}$/.test(token))throw Error('本机设备密钥无效')
  const devices=preview?null:registry(dir)
  const env={hasDevice:devices?.has,DB:database(resolve(dir,'dev.sqlite')),DEVICE_HASHES:[createHash('sha256').update(token).digest('hex'),preview?null:process.env.TODOFLOW_HASHES].filter(Boolean).join(',')}
  const auth=preview?null:accounts(dir,{register:options.register??(bind==='127.0.0.1'),clock:options.clock})
  const server=create(async(req,res)=>{
    const stop=code=>res.writeHead(code).end()
    try{
      const origin=(tls?'https':'http')+'://127.0.0.1:'+server.address().port
      if(preview&&(req.headers.host!==origin.slice(7)||(req.headers.origin&&req.headers.origin!==origin)))return stop(403)
      if(!/^\/(?!\/)/.test(req.url))return stop(400)
      const url=new URL(req.url,origin)
      if(url.origin!==origin)return stop(400)
      const accountPath=url.pathname.startsWith('/v1/auth/')
      if(accountPath&&!auth)return stop(404)
      if(accountPath||url.pathname==='/v1/sync'){
        if(accountPath&&req.headers.origin&&req.headers.origin!==((tls?'https':'http')+'://'+req.headers.host))return stop(403)
        if(accountPath&&req.headers['sec-fetch-site']==='cross-site')return stop(403)
        if(req.method==='GET'&&(req.headers['transfer-encoding']||Number(req.headers['content-length'])))return stop(400)
        const headers=new Headers(req.headers)
        if(preview&&headers.get('x-todoflow')==='local'&&
           (!headers.get('sec-fetch-site')||headers.get('sec-fetch-site')==='same-origin')&&
           !headers.has('authorization'))headers.set('Authorization','Bearer '+token)
        const chunks=[];let size=0
        for await(const chunk of req){
          if((size+=chunk.length)>(accountPath?4096:1048576))return stop(413)
          chunks.push(chunk)
        }
        const request=new Request(url,{headers,method:req.method,body:size?Buffer.concat(chunks):undefined})
        let result
        if(accountPath)result=await auth.handle(request,req.socket.remoteAddress)
        else{
          const tenant=auth?.lease(headers.get('authorization'))
          try{result=await worker.fetch(request,tenant?.env||env)}finally{tenant?.release()}
        }
        return res.writeHead(result.status,Object.fromEntries(result.headers)).end(Buffer.from(await result.arrayBuffer()))
      }
      if(req.method!=='GET')return stop(405)
      const path=url.pathname==='/'?'/index.html':url.pathname
      if(!/^\/(?:assets\/)?[a-z0-9._-]+$/i.test(path)||!types[extname(path)])return stop(404)
      const file=resolve(dist,'.'+path)
      if(!existsSync(file)||!statSync(file).isFile())return stop(404)
      res.writeHead(200,{'Content-Type':types[extname(path)],'X-Content-Type-Options':'nosniff','Cache-Control':'no-store','Referrer-Policy':'no-referrer',
       'Content-Security-Policy':"default-src 'self'; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; base-uri 'none'; object-src 'none'"}).end(readFileSync(file))
    }catch{stop(400)}
  })
  server.requestTimeout=15000
  server.headersTimeout=10000
  server.once('close',()=>{env.DB.close();devices?.close();auth?.close()})
  server.listen(port,bind)
  return server
}
if(import.meta.main){
  const preview=process.argv.includes('--preview')
  const options=preview?{}:{register:process.env.TODOFLOW_REGISTER===undefined?undefined:process.env.TODOFLOW_REGISTER==='1',bind:process.env.TODOFLOW_BIND,cert:process.env.TODOFLOW_TLS_CERT,key:process.env.TODOFLOW_TLS_KEY}
  const port=Number(process.env.PORT||(preview?17831:17832))
  const server=host(dataDir(preview),port,preview,options)
  server.on('listening',()=>console.log('ToDoFlow Next · '+(options.cert?'https':'http')+'://'+(options.bind||'127.0.0.1')+':'+server.address().port))
}

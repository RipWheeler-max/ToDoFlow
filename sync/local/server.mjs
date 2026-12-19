import {createServer} from 'node:http';
import {createHash,randomBytes} from 'node:crypto';
import {mkdirSync,writeFileSync,readFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {database} from './db.mjs';
import worker from '../worker/index.js';
export function start(dir,port=0){
  mkdirSync(dir,{recursive:true,mode:0o700});
  const file=resolve(dir,'device.key');
  if(!existsSync(file))writeFileSync(file,randomBytes(32).toString('base64url'),{mode:0o600,flag:'wx'});
  const token=readFileSync(file,'utf8').trim();
  const env={DB:database(resolve(dir,'dev.sqlite')),DEVICE_HASHES:createHash('sha256').update(token).digest('hex')};
  const server=createServer(async(req,res)=>{
    try{
      const chunks=[];let n=0;
      for await(const chunk of req){
        if((n+=chunk.length)>1048576){res.writeHead(413).end();return;}
        chunks.push(chunk);
      }
      const request=new Request('http://127.0.0.1'+req.url,{method:req.method,headers:req.headers,
         body:n?Buffer.concat(chunks):undefined});
      const result=await worker.fetch(request,env);
      res.writeHead(result.status,Object.fromEntries(result.headers)).end(Buffer.from(await result.arrayBuffer()));
    }catch{res.writeHead(400).end();}
  });
  server.on('close',()=>env.DB.close());
  return new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(port,'127.0.0.1',()=>resolve({server,url:'http://127.0.0.1:'+server.address().port+'/v1/sync',token}));
  });
}
if(import.meta.main){
  const instance=await start('.state',17831);
  console.log('ToDoFlow 开发服务已启动',instance.url);
}

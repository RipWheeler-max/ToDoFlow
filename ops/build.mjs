import {readFileSync,writeFileSync,mkdirSync,chmodSync} from 'node:fs'
import {resolve,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
const here=dirname(fileURLToPath(import.meta.url))
export function dashboard(data={}){
 const json=JSON.stringify(data).replaceAll('<','\\u003c')
 return readFileSync(resolve(here,'dashboard.html'),'utf8')
  .replace('application/json">{}</script>',()=> 'application/json">'+json+'</script>')
  .replace('<script src="app.js"></script>',()=>'<script>'+readFileSync(resolve(here,'app.js'),'utf8')+'</script>')
}
if(import.meta.main){
 const dir=resolve(here,'../.owner')
 mkdirSync(dir,{recursive:true,mode:0o700})
 chmodSync(dir,0o700)
 const target=resolve(dir,'ToDoFlow-Admin.html')
 const data=JSON.parse(readFileSync(0,'utf8')||'{}')
 writeFileSync(target,dashboard(data),{mode:0o600})
 chmodSync(target,0o600)
 console.log(target)
}

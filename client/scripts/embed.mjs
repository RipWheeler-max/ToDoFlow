import {cpSync,mkdirSync,rmSync,copyFileSync} from 'node:fs'
const base='src-tauri/agent/server'
rmSync(base,{recursive:true,force:true})
mkdirSync(base+'/sync',{recursive:true})
for(const dir of ['drizzle','worker','local'])cpSync('../sync/'+dir,base+'/sync/'+dir,{recursive:true})
copyFileSync('../sync/package.json',base+'/sync/package.json')
cpSync('dist',base+'/client/dist',{recursive:true,filter:path=>!path.endsWith('ToDoFlow-Next.html')})

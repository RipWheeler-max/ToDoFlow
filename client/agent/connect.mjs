import {existsSync,readFileSync,writeFileSync,renameSync,unlinkSync,lstatSync,mkdirSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {homedir} from 'node:os'
import {randomUUID} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
const key='todoflow-next'
function ensure(ok){if(!ok)throw Error('发现冲突，未覆盖配置。请手动核对。')}
const match=(obj,entry)=>obj?.command===entry.command&&JSON.stringify(obj.args)===JSON.stringify(entry.args)
export function google(home,entry,add){
 const path=join(home,'.gemini/config/mcp_config.json')
 const old=existsSync(path)?readFileSync(path,'utf8'):null
 ensure(!existsSync(path)||!lstatSync(path).isSymbolicLink())
 const obj=old?.trim()?JSON.parse(old):{}
 ensure(obj&&typeof obj==='object'&&!Array.isArray(obj))
 if(obj.mcpServers===undefined)obj.mcpServers={}
 const servers=obj.mcpServers
 ensure(servers&&typeof servers==='object'&&!Array.isArray(servers))
 if(Object.hasOwn(servers,key))ensure(match(servers[key],entry))
 if(add===!!servers[key])return
 if(add)servers[key]=entry;else delete servers[key]
 mkdirSync(dirname(path),{recursive:true})
 const tmp=join(dirname(path),'.todoflow-'+randomUUID())
 try{
  writeFileSync(tmp,JSON.stringify(obj,null,2),{flag:'wx',mode:0o600})
  ensure((existsSync(path)?readFileSync(path,'utf8'):null)===old)
  renameSync(tmp,path)
 }finally{if(existsSync(tmp))unlinkSync(tmp)}
}
function codex(home,entry,add){
 const cli=[join(home,'.local/bin/codex'),'/opt/homebrew/bin/codex','/usr/local/bin/codex','/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex',join(home,'.local/bin/codex.exe')].find(existsSync)||'codex'
 const run=args=>execFileSync(cli,['mcp',...args],{cwd:home,stdio:['ignore','pipe','ignore'],timeout:15000,encoding:'utf8'})
 const lookup=()=>JSON.parse(run(['list','--json'])).find(t=>t.name===key)
 const before=lookup()
 if(before)ensure(match(before.transport,entry))
 if(add&&!before)run(['add',key,'--',entry.command,...entry.args])
 if(!add&&before)run(['remove',key])
 const after=lookup()
 ensure(add?match(after?.transport,entry):!after)
}
if(import.meta.main){
 try{
 const [client,operation,path]=process.argv.slice(2)
 const add=operation==='add'
 ensure(['add','remove'].includes(operation)&&['codex','antigravity'].includes(client))
 const script=fileURLToPath(new URL('./stdio.mjs',import.meta.url))
 ensure(existsSync(path)&&existsSync(script))
 const db=new DatabaseSync(path,{readOnly:true})
 const enabled=db.prepare("select value from settings where key='agent-enabled'").get()?.value==='true'
 db.close()
 if(add&&!enabled)throw Error('请先开启本机连接')
 const entry={command:process.execPath,args:[script,'--db',path]}
 if(client==='codex')codex(homedir(),entry,add);else google(homedir(),entry,add)
 }catch{console.error('未能完成配置，请检查客户端、权限或同名的 MCP 连接。');process.exitCode=1}
}

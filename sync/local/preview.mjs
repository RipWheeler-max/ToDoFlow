// Keeps the server in the foreground. The packaged desktop app is independent.
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {host} from './host.mjs'
import {dataDir} from './devices.mjs'
const server=host(dataDir(true),17831,true)
try {
  await once(server,'listening')
  const url='http://127.0.0.1:17831/'
  console.log('ToDoFlow Next ·',url,'\nPress Ctrl+C to stop.')
  const program=process.platform==='win32'?'explorer.exe':process.platform==='darwin'?'open':'xdg-open'
  const tab=spawn(program,[url],{stdio:'ignore',windowsHide:true})
  tab.on('error',()=>console.log('Open',url))
  tab.unref()
}catch(e){
  console.error(e.code==='EADDRINUSE'?'Port 17831 is in use. Close the previous preview first.':e.message)
  process.exitCode=1
}

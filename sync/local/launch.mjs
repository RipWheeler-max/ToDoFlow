// Windows browser shell and Mac browser mode share the authenticated local server.
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {join} from 'node:path'
import {existsSync} from 'node:fs'
import {host} from './host.mjs'
import {dataDir} from './devices.mjs'
const url='http://127.0.0.1:17832/'
const server=host(dataDir(),17832,false)
try{
  await once(server,'listening')
  console.log('ToDoFlow Next · '+url+'\nLeave this window open. Press Ctrl+C to stop.')
  if(!process.argv.includes('--no-open')){
    let program=process.platform==='win32'?'explorer.exe':process.platform==='darwin'?'open':'xdg-open'
    let args=[url]
    if(process.platform==='win32'){
      for(const dir of [process.env['ProgramFiles(x86)'],process.env.ProgramFiles].filter(Boolean)){
        const edge=join(dir,'Microsoft','Edge','Application','msedge.exe')
        if(existsSync(edge)){program=edge;args=['--app='+url,'--window-size=1110,680'];break}
      }
    }
    const shell=spawn(program,args,{stdio:'ignore',windowsHide:true})
    shell.on('error',()=>console.log('Open '+url+' in your browser.'))
    shell.unref()
  }
}catch(e){
  console.error(e.code==='EADDRINUSE'?'Port 17832 is already in use. Close the previous local service first.':e.message)
  process.exitCode=1
}

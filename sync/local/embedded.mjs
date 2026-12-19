// Desktop-owned child: never bind a LAN interface, ignore inherited server settings.
import {host} from './host.mjs'
import {isAbsolute} from 'node:path'
const dir=process.argv[2]
if(!dir||!isAbsolute(dir))process.exit(1)
delete process.env.TODOFLOW_HASHES
const server=host(dir,0,false,{bind:'127.0.0.1',register:true})
server.once('listening',()=>process.stdout.write(String(server.address().port)+'\n'))
process.stdin.on('end',()=>{server.close();server.closeAllConnections()})
process.stdin.resume()

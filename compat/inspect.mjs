// Optional offline inspection of a user-selected export. No network or file writes.
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {fromMac,toMac,changeBody} from '../client/src/compat/workspace.ts'

if (process.argv.length !== 3) {
  console.error('请指定一个从 Mac 导出的 ToDoFlow JSON 备份。')
  process.exitCode=2
} else {
  try {
    let input
    try { input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(readFileSync(process.argv[2]))) }
    catch { throw new Error('无法读取文件，或文件不是有效的 UTF-8 JSON。') }
    const {items,local,warnings}=fromMac(input)
    const body=changeBody(items,0,randomUUID())
    const result=toMac(JSON.parse(body).items,local)
    if (!isDeepStrictEqual({...input,schema:2},result)) {
      throw new Error('往返后有字段或顺序差异，需复核原备份。')
    }
    console.log('清单可往返转换。原文件未改动。')
    console.log('清单内 '+input.tree.items.length+' 项，回收站含子项共 '+(items.length-input.tree.items.length)+' 项。')
    console.log('同步报文大小 '+Buffer.byteLength(body)+' 字节，未发送。')
    console.log('本机保留 '+input.pins.length+' 个桌面小窗的设置和 '+Object.keys(local.images).length+' 个图片图标。')
    for (const warning of new Set(warnings)) console.log(warning)
  } catch (error) {
    console.error('未通过检查。'+error.message)
    process.exitCode=1
  }
}

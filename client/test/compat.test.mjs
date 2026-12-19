import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {fromMac,toMac,checkItems,changeBody,root} from '../src/compat/workspace.ts'

const read = name => JSON.parse(readFileSync(new URL('./fixtures/'+name+'.json',import.meta.url),'utf8'))
const v2 = () => read('mac-v2')
const id = n=>'aabbccdd-0022-4000-8000-'+String(n).padStart(12,'0')
const op = '885c99ce-c312-43d8-95c6-00cca2bf13c3'

test('schema 1 读入后按 schema 2 导出',()=>{
  const v1=read('mac-v1')
  const {items,local}=fromMac(v1)
  assert.equal(items[0].parent,null)
  assert.deepEqual(toMac(items,local),{...v1,schema:2})
})
test('十层、同名、重排、暂停和带时间的闰日完整往返',()=>{
  const original=v2()
  const {items,local,warnings}=fromMac(original)
  assert.equal(items.length,17)
  assert.equal(items.find(t=>t.id===id(12)).paused,true)
  assert.equal(items.find(t=>t.id===id(13)).done,true)
  assert.equal(items.find(t=>t.id===id(10)).deadline,'2028-02-29T00:05')
  assert.equal(items.find(t=>t.id===id(17)).deadline,'2027-01-01')
  assert.equal(items.find(t=>t.id===id(15)).deleted,1800000000000)
  assert.deepEqual(warnings,[])
  assert.deepEqual(toMac([...items].reverse(),local),v2())
  assert.deepEqual(original,v2())
})
test('另一台设备可恢复整支和原先的同级顺序',()=>{
  const {items}=fromMac(v2())
  const peer=toMac(items)
  assert.equal(peer.deleted[0].nextID,id(17).toUpperCase())
  assert.deepEqual(peer.pins,[])
  assert.equal(peer.selected,root)
  assert.equal(peer.backdrop,undefined)
  items.find(t=>t.id===id(15)).deleted=null
  const restored=toMac(items)
  assert.equal(restored.deleted,undefined)
  assert.deepEqual(restored.tree.items.filter(t=>t.parent===id(1).toUpperCase()).map(t=>t.id.toLowerCase()),[18,14,2,15,17].map(id))
  assert.equal(restored.tree.items.find(t=>t.id===id(16).toUpperCase()).parent,id(15).toUpperCase())
})
test('同时删除子分支、父分支，分别恢复时不提前恢复子分支',()=>{
  const {items}=fromMac(v2())
  items.find(t=>t.id===id(1)).deleted=1800000001000
  const peer=toMac(items)
  assert.equal(peer.deleted.length,2)
  const {items:roundtrip}=fromMac(peer)
  const rootNode=roundtrip.find(t=>t.id===id(1))
  rootNode.deleted=null
  const partial=toMac(roundtrip)
  assert.equal(partial.deleted.length,1)
  assert.equal(partial.deleted[0].subtree.length,1)
  assert.equal(partial.tree.items.some(t=>t.id===id(16).toUpperCase()),false)
})
test('回收站原上级丢失或层级过深时可以恢复至顶层',()=>{
  for (const n of [99,10]) {
    const data=v2()
    data.deleted[0].head.parent=id(n).toUpperCase()
    const {items,local,warnings}=fromMac(data)
    assert.equal(warnings.length,1)
    assert.deepEqual(toMac(items,local),data)
    assert.equal(items.find(t=>t.id===id(15)).parent,null)
    assert.equal(toMac(items).deleted[0].head.parent,root)
  }
})
test('图片、窗口、回执、路径和原上级备注留在本机',()=>{
  const original=v2()
  original.tree.items[2].icon={image:'Y29tcGF0'}
  original.backdrop.image='YmFja2dyb3VuZA=='
  original.receipts=[{key:'token-private',digest:'digest',ids:[]}]
  original.deleted[0].date+=0.000123
  original.deleted[0].parentName='private-name'
  const {items,local}=fromMac(original)
  const body=changeBody(items,0,op)
  assert.doesNotMatch(body,/Y29tcGF0|YmFja2dyb3VuZA==|private-name|token-private|pins|frame|image|receipts|selected|backdrop|columnWidths|rowHeights/)
  assert.deepEqual(toMac(JSON.parse(body).items,local),original)
  assert.throws(()=>changeBody([{...items[0],image:'blocked'}],0,op))
})
for (const name of ['duplicate','orphan','cycle','too-deep']) {
  test('拒绝 Swift 非法样本 '+name,()=>assert.throws(()=>fromMac(read('invalid-'+name))))
}
test('回收站不能指向活动子项、无关分支或自身',()=>{
  const bad=v2()
  bad.deleted[0].subtree[0].parent=id(2).toUpperCase()
  assert.throws(()=>fromMac(bad))
  bad.deleted[0].subtree[0].parent=root
  assert.throws(()=>fromMac(bad))
  bad.deleted[0].subtree[0].parent=bad.deleted[0].head.id
  bad.deleted[0].head.parent=bad.deleted[0].subtree[0].id
  assert.throws(()=>fromMac(bad))
})
test('未知备份版本、非法状态、无效日期和非布尔完成标记被拒绝',()=>{
  assert.throws(()=>fromMac({...v2(),schema:3}))
  for (const attrs of [{deadline:'2026-02-29'},{deadline:'2026-02-01T24:00'},{paused:true},{done:1},{color:10},{title:'   '}]) {
    const data=v2()
    Object.assign(data.tree.items[1],attrs)
    assert.throws(()=>fromMac(data))
  }
  const {items}=fromMac(v2())
  assert.throws(()=>checkItems([...items,items[0]]))
})
test('同步报文按 UTF-8 字节数限长，不截断备注',()=>{
  const {items}=fromMac(v2())
  for (const item of items) item.note='汉'.repeat(24000)
  assert.throws(()=>changeBody(items,0,op),/1 MiB/)
  assert.equal(items[0].note.length,24000)
})

test('清单数量边界为 5000 项，不自动丢弃多余事项',()=>{
  const {items:[sample]}=fromMac(read('mac-v1'))
  const data=Array.from({length:5001},(_,i)=>({...sample,id:id(i+1),rank:i}))
  assert.equal(checkItems(data.slice(0,5000)).size,5000)
  assert.throws(()=>checkItems(data),/5000/)
})
test('先后删除相邻同名项，按顺序恢复时正确找到下一项',()=>{
  const {items}=fromMac(v2())
  const second=items.find(t=>t.id===id(17))
  second.deleted=1800000001000
  const exported=toMac(items)
  assert.equal(exported.deleted[1].nextID,id(17).toUpperCase())
  const result=fromMac(exported)
  result.items.forEach(t=>t.deleted=null)
  assert.deepEqual(toMac(result.items).tree.items.filter(t=>t.parent===id(1).toUpperCase()).map(t=>t.id.toLowerCase()),[18,14,2,15,17].map(id))
})

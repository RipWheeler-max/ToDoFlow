// The wire format has an explicit allowlist. Device preferences and image bytes
// are never spread into a network record.
export interface SyncItem {
  id: string
  parent: string | null
  title: string
  note: string
  done: boolean
  paused: boolean
  deadline: string | null
  color: number
  symbol: string | null
  character: string | null
  rank: number
  deleted: number | null
}

type Obj = Record<string, unknown>
type Tombstone = {
  date: number
  parent: string | null
  parentName: string
  nextID: string | null
  detached: boolean
}
export interface LocalFields {
  preferences: Obj
  images: Record<string, string>
  trash: Record<string, Tombstone>
}
export interface Migration {
  items: SyncItem[]
  local: LocalFields
  warnings: string[]
}
export const root = '00000000-0000-0000-0000-000000000000'
const epoch = 978307200 // seconds from the Unix epoch to Foundation's reference date
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
const keys = new Set('id parent title note done paused deadline color symbol character rank deleted'.split(' '))
const fail = (message: string): never => { throw new Error(message) }

function record(v: unknown, label: string): Obj {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return fail(label + ' 格式错误')
  return v as Obj
}
function list(v: unknown, label: string): unknown[] {
  return Array.isArray(v) ? v : fail(label + ' 应为列表')
}
function identifier(v: unknown, allowRoot=false): string {
  if (typeof v !== 'string' || !uuid.test(v.toLowerCase()) || (!allowRoot && v === root)) return fail('标识符无效')
  return v.toLowerCase()
}
function str(v: unknown, key: string, limit: number): string {
  if (typeof v !== 'string' || v.length > limit) return fail(key + ' 格式错误或过长')
  return v
}
function optional(v: unknown): string | null {
  return v == null ? null : str(v,'图标',100)
}
function checkDate(v: unknown): boolean {
  if (v === null) return true
  if (typeof v !== 'string' || !/^(?!0000)\d{4}-\d{2}-\d{2}(T([01]\d|2[0-3]):[0-5]\d)?$/.test(v)) return false
  const day = v.slice(0,10)
  const d = new Date(day+'T00:00:00Z')
  return Number.isFinite(+d) && d.toISOString().slice(0,10) === day
}
function fromItem(value: unknown, deleted: number | null): SyncItem {
  const obj = record(value, '待办')
  const icon = obj.icon == null ? {} : record(obj.icon, '图标')
  return {
    id: identifier(obj.id), parent: obj.parent === root ? null : identifier(obj.parent),
    title: str(obj.title,'标题',2048), note: str(obj.note,'备注',65536),
    done: obj.done as boolean, paused: (obj.paused ?? false) as boolean,
    deadline: (obj.deadline ?? null) as string | null, color: obj.color as number,
    symbol: optional(icon.symbol), character: optional(icon.character), rank: 0, deleted,
  }
}
function walk(
  start: SyncItem, index: Map<string, SyncItem>, until?: string
): SyncItem[] {
  const path: SyncItem[] = []
  let current = start
  for (;;) {
    if (path.length >= 10) fail('层级超过十层或存在循环')
    path.push(current)
    if (current.id === until || current.parent === null) return path
    current = index.get(current.parent) ?? fail('上级不存在或存在循环')
  }
}

export function checkItems(items: SyncItem[]) {
  if (!Array.isArray(items) || items.length > 5000) return fail('清单须为数组且最多 5000 项')
  const index = new Map<string,SyncItem>()
  for (const item of items) {
    if (Object.keys(record(item,'待办')).some(k => !keys.has(k))) fail('待办包含不支持的字段')
    if (identifier(item.id) !== item.id || index.has(item.id)) fail('待办标识重复或格式无效')
    if (item.parent !== null && identifier(item.parent) !== item.parent) fail('上级标识无效')
    if (!str(item.title,'标题',2048).trim()) fail('标题不能为空')
    str(item.note,'备注',65536)
    if (typeof item.done !== 'boolean' || typeof item.paused !== 'boolean' ||
        (item.paused && (item.done || item.parent !== null))) fail('完成或暂停状态错误')
    if (!checkDate(item.deadline)) fail('截止日期无效')
    if (!Number.isInteger(item.color) || item.color < 0 || item.color > 9) fail('颜色编号超出范围')
    if (!Number.isSafeInteger(item.rank)) fail('排序值无效')
    if (item.deleted !== null && (!Number.isSafeInteger(item.deleted) || item.deleted <= 0)) fail('删除时间无效')
    if (item.symbol !== null) str(item.symbol,'符号',100)
    if (item.character !== null) str(item.character,'图标',100)
    index.set(item.id,item)
  }
  for (const item of items) walk(item,index)
  return index
}

// Only the returned string may be sent via PUT. Payload limits count UTF-8 bytes.
export function changeBody(items: SyncItem[], base: number, op: string): string {
  checkItems(items)
  if (!Number.isSafeInteger(base) || base < 0 || !uuid.test(op)) fail('版本或操作编号无效')
  const body = JSON.stringify({base,op,items})
  if (new TextEncoder().encode(body).length > 1048576) fail('同步内容超过 1 MiB，请先缩减清单')
  return body
}

export function fromMac(value: unknown): Migration {
  const source = record(value,'备份')
  const {tree,deleted,schema,...preferences} = source
  if (schema !== 1 && schema !== 2) fail('只支持 Mac 备份格式 1 或 2')
  identifier(preferences.selected,true)
  list(preferences.pins,'桌面小窗')
  if (typeof preferences.hideDone !== 'boolean') fail('缺少已完成显示设置')
  const local: LocalFields = {preferences,images:{},trash:{}}
  const warnings: string[] = []
  const items: SyncItem[] = []
  const index = new Map<string,SyncItem>()
  function add(raw: unknown, stamp: number | null = null) {
    if (index.size >= 5000) fail('清单超过 5000 项')
    const item = fromItem(raw, stamp)
    if (index.has(item.id)) fail('待办标识重复')
    const icon = (raw as Obj).icon
    const image = icon && record(icon,'图标').image
    if (image != null) {
      if (typeof image !== 'string' || image.length % 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(image))
        return fail('图片编码错误')
      local.images[item.id] = image
    }
    index.set(item.id,item)
    return item
  }
  for (const raw of list(record(tree,'清单').items,'待办')) items.push(add(raw))
  checkItems(items) // an active child may never refer to a removed parent
  const entries = list(deleted ?? [],'回收站').map(raw => {
    const entry = record(raw,'已删除分支')
    if (typeof entry.date !== 'number' || !Number.isFinite(entry.date)) return fail('删除时间无效')
    const head = add(entry.head,Math.round((entry.date+epoch)*1000))
    const children = list(entry.subtree,'已删除子项').map(row => add(row))
    const fragment = new Map([head,...children].map(item => [item.id,item]))
    for (const child of children) {
      const path = walk(child,fragment,head.id)
      if (path.at(-1)?.id !== head.id) fail('回收站子项不属于该分支')
    }
    if (head.parent && (fragment.has(head.parent) || head.paused)) fail('回收站上级错误')
    local.trash[head.id] = {
      date: entry.date, parent: head.parent, parentName: str(entry.parentName,'原上级名称',Number.MAX_SAFE_INTEGER),
      nextID: entry.nextID == null ? null : identifier(entry.nextID), detached:false,
    }
    return {head,children}
  })
  // The Mac app stores newest deletions first. Reinsert in that order so a
  // later-deleted anchor already exists when we look for the original next ID.
  const attached = new Map(items.map(t=>[t.id,t]))
  for (const {head,children} of entries) {
    const meta = local.trash[head.id]
    const parent = head.parent && attached.get(head.parent)
    const height = children.reduce((h,t)=>Math.max(h,walk(t,index,head.id).length),1)
    if (head.parent && (!parent || walk(parent,attached).length + height > 10)) {
      // The original parent may have moved deeper after deletion.
      head.parent = null
      meta.detached = true
      warnings.push('已删除分支的原上级不可用，恢复时将放在顶层。')
    }
    const position = meta.detached ? -1 : items.findIndex(t=>t.id===meta.nextID && t.parent===head.parent)
    items.splice(position < 0 ? items.length : position,0,head)
    items.push(...children)
    for (const t of [head,...children]) attached.set(t.id,t)
  }
  items.forEach((item,i)=>item.rank=i)
  checkItems(items)
  return {items,local,warnings}
}

export function toMac(items: SyncItem[], local?: LocalFields): Obj {
  const index = checkItems(items)
  const ordered = items.slice().sort((a,b)=>a.rank-b.rank)
  const rows: SyncItem[] = []
  const branches = new Map<string,SyncItem[]>()
  for (const item of ordered) {
    const removed = walk(item,index).find(t=>t.deleted !== null)
    if (!removed) rows.push(item)
    else {
      const bucket = branches.get(removed.id) ?? []
      if (removed.id !== item.id) bucket.push(item)
      branches.set(removed.id,bucket)
    }
  }
  const upper = (id: string | null) => id?.toUpperCase() ?? root
  function encode(item: SyncItem, parent=item.parent) {
    const icon: Obj = {}
    if (item.symbol !== null) icon.symbol = item.symbol
    if (item.character !== null) icon.character = item.character
    if (local?.images[item.id] && item.symbol===null && item.character===null) icon.image = local.images[item.id]
    const row: Obj = {
      id:upper(item.id),parent:upper(parent),title:item.title,note:item.note,done:item.done,color:item.color,
    }
    if (item.paused) row.paused = true
    if (item.deadline !== null) row.deadline = item.deadline
    if (Object.keys(icon).length) row.icon = icon
    return row
  }
  const deleted = ordered.filter(t=>t.deleted!==null).sort((a,b)=>b.deleted!-a.deleted!).map(head=>{
    const meta = local?.trash[head.id]
    const saved = meta && Math.round((meta.date+epoch)*1000) === head.deleted &&
      (meta.detached ? head.parent===null : meta.parent===head.parent) ? meta : null
    const nextID = saved ? saved.nextID : ordered.slice(ordered.indexOf(head)+1)
      .find(t=>t.parent===head.parent && (t.deleted === null || t.deleted > head.deleted!))?.id
    const entry: Obj = {
      head:encode(head,saved?.parent ?? head.parent),
      date:saved?.date ?? (head.deleted!/1000-epoch),
      parentName:saved?.parentName ?? (head.parent ? index.get(head.parent)!.title : '我的项目'),
      subtree:branches.get(head.id)!.map(child=>encode(child)),
    }
    if (nextID) entry.nextID=upper(nextID)
    return entry
  })
  const workspace: Obj = {selected:root,pins:[],hideDone:false,...local?.preferences,schema:2,tree:{items:rows.map(row=>encode(row))}}
  if (deleted.length) workspace.deleted=deleted
  return workspace
}

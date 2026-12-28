// Personal workspace. Require a per-device secret on BOTH private Sites and standalone Workers.
// Only non-reversible token digests belong in the server's DEVICE_HASHES secret.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const zero = '00000000-0000-0000-0000-000000000000';
const maxBytes = 1024 * 1024;
const reply = (status, data) => Response.json(data, {status, headers: {
  'cache-control':'private, no-store', 'x-content-type-options':'nosniff'
}});
const reject = (status, code) => reply(status, {error:code});
const fields = new Set(['id','parent','title','note','done','paused','deadline','color','symbol','character','rank','deleted']);
function calendarDate(v) {
  if (v === null) return true;
  if (typeof v !== 'string' || !/^(?!0000)\d{4}-\d\d-\d\d(?:T(?:[01]\d|2[0-3]):[0-5]\d)?$/.test(v)) return false;
  const d = new Date(v.slice(0,10)+'T00:00:00Z');
  return !isNaN(+d) && d.toISOString().slice(0,10) === v.slice(0,10);
}
function valid(items, before) {
  if (!Array.isArray(items) || items.length>5000) return false;
  const byId = new Map();
  for (const t of items) {
    if (!t || typeof t!=='object' || Object.keys(t).some(k=>!fields.has(k)) ||
        typeof t.id!=='string' || !uuid.test(t.id) || t.id===zero || byId.has(t.id) ||
        (t.parent!==null && (typeof t.parent!=='string' || !uuid.test(t.parent))) ||
        typeof t.title!=='string' || !t.title.trim() || t.title.length>2048 ||
        typeof t.note!=='string' || t.note.length>65536 ||
        typeof t.done!=='boolean' || typeof t.paused!=='boolean' ||
        (t.paused && (t.done || t.parent!==null)) || !calendarDate(t.deadline) ||
        !Number.isSafeInteger(t.rank) || !Number.isInteger(t.color) || t.color<0 || t.color>9 ||
        (t.deleted!==null && (!Number.isSafeInteger(t.deleted) || t.deleted<=0)) ||
        [t.character,t.symbol].some(v=>v!==null && (typeof v!=='string'||v.length>100))) return false;
    byId.set(t.id,t);
  }
  // A removed branch remains in the graph. The deletion timestamp lives on its head.
  if (before.some(t=>!byId.has(t.id))) return false;
  for (const t of items) {
    let at=t;
    for(let depth=1; at.parent!==null; depth++){
      at=byId.get(at.parent);
      if(!at || depth>=10) return false;
    }
  }
  return true;
}
async function authorized(request, env) {
  const token = /^Bearer ([A-Za-z0-9_-]{43,128})$/.exec(request.headers.get('authorization')||'')?.[1];
  if (!token || !(env.DEVICE_HASHES||env.hasDevice)) return false;
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
  const hex = Array.from(new Uint8Array(digest), n=>n.toString(16).padStart(2,'0')).join('');
  return (env.DEVICE_HASHES||'').split(',').some(value=>value.trim()===hex) || !!env.hasDevice?.(hex);
}
async function handle(req,env) {
  if (new URL(req.url).pathname!=='/v1/sync') return reject(404,'not_found');
  if (!await authorized(req,env)) return reject(401,'unauthorized');
  const db=env.DB;
  return syncWorkspace(req,{
    read:small=>db.prepare(small?'SELECT revision FROM workspace WHERE id=1':
      'SELECT revision,last_op,payload FROM workspace WHERE id=1').first(),
    commit(revision,op,payload){
      // One compare-and-swap statement, including the first writer race.
      return db.prepare(
        'INSERT INTO workspace (id,revision,last_op,payload,changed_ms) VALUES (1,?1,?2,?3,?4) '+
        'ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,last_op=excluded.last_op,'+
        'payload=excluded.payload,changed_ms=excluded.changed_ms WHERE workspace.revision=?5'
      ).bind(revision+1,op,payload,Date.now(),revision).run();
    }
  });
}
// Only call after authenticating the request and scoping the store to its owner.
export async function syncWorkspace(req,store) {
  if (req.method!=='GET' && req.method!=='PUT') return reject(405,'method');
  if(req.method==='GET'){
    const known=req.headers.get('x-todoflow-revision')
    if(known!==null&&/^\d+$/.test(known)){
      const current=await store.read(true)
      const revision=current?.revision??0
      if(Number(known)===revision)return reply(200,{revision})
    }
  }
  const row=await store.read(false);
  const revision=row?.revision??0;
  const items=row?JSON.parse(row.payload):[];
  if(req.method==='GET'){
    const snapshot=reply(200,{revision,items});
    snapshot.headers.set('x-todoflow-snapshot','1');
    return snapshot;
  }
  if (req.headers.get('content-type')?.split(';')[0].trim()!=='application/json') return reject(415,'json_required');
  if (+req.headers.get('content-length')>maxBytes) return reject(413,'too_large');
  const body=await req.arrayBuffer();
  if (body.byteLength>maxBytes) return reject(413,'too_large');
  let change;
  try {change=JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:false}).decode(body));} catch {return reject(400,'invalid_json');}
  if (!change || typeof change.op!=='string' || !uuid.test(change.op) ||
      !Number.isSafeInteger(change.base) || change.base<0 ||
      Object.keys(change).some(key=>!['op','base','items','changes'].includes(key)) ||
      ('items' in change)===('changes' in change)) return reject(400,'bad_request');
  if('changes' in change){
    if(!Array.isArray(change.changes)||!change.changes.length||change.changes.length>5000)
      return reject(400,'bad_patch');
    const merged=new Map(items.map(item=>[item.id,item]));
    const seen=new Set();
    for(const t of change.changes){
      if(!t||typeof t.id!=='string'||seen.has(t.id))return reject(422,'invalid_patch');
      seen.add(t.id);
      merged.set(t.id,t);
    }
    change.items=[...merged.values()];
  }
  const payload=JSON.stringify(change.items);
  if(new TextEncoder().encode(payload).byteLength>maxBytes)return reject(413,'too_large');
  if(row?.last_op===change.op){
    if (row.payload!==payload || change.base!==revision-1) return reject(409,'op_reused');
    return reply(200,{revision});
  }
  if(change.base!==revision) return reject(409,'stale');
  if(!valid(change.items,items)) return reject(422,'invalid_tree');
  const result=await store.commit(revision,change.op,payload);
  return result.meta.changes===1?reply(200,{revision:revision+1}):reject(409,'stale');
}
export default { async fetch(req,env){
  try{return await handle(req,env);}catch{return reject(503,'unavailable');}
}};

import {DatabaseSync} from 'node:sqlite'
import {createInterface} from 'node:readline'
import {randomUUID,createHash} from 'node:crypto'
import {existsSync} from 'node:fs'
import {change,tree,make,deadline,today} from './model.mjs'
import {changeBody,checkItems} from './workspace.mjs'

const string={type:'string'},boolean={type:'boolean'},integer={type:'integer'},date={type:['string','null']}
const schema=(properties,required=[])=>({type:'object',properties,required,additionalProperties:false})
const row=schema({title:string,note:string,level:integer,deadline:date},['title'])
const tools=[
 ['todo_list','查项目、子项或搜索名称，默认不读取备注',schema({query:string,parent_id:string,offset:integer,limit:integer,include_notes:boolean,due:{enum:['today','overdue','upcoming','none']}})],
 ['todo_create','按顺序批量添加，level 1 为目标下第一级。重试请复用 request_id',schema({request_id:string,parent_id:string,items:{type:'array',items:row}},['request_id','items'])],
 ['todo_update','修改指定事项，deadline 传 null 可清除',schema({id:string,title:string,note:string,deadline:date,done:boolean},['id'])],
 ['todo_delete','仅将明确要求删除的事项及其子项移到回收站，可恢复',schema({id:string},['id'])]
].map(([name,description,inputSchema])=>({name,description,inputSchema}))
function guard(ok,msg='参数无效'){if(!ok)throw Error(msg)}
function validate(obj,rule){
 guard(obj&&typeof obj==='object'&&!Array.isArray(obj)&&rule.required.every(k=>Object.hasOwn(obj,k)))
 for(const [key,value] of Object.entries(obj)){
  guard(Object.hasOwn(rule.properties,key))
  const r=rule.properties[key]
  if(r.enum)guard(r.enum.includes(value))
  else if(r.type==='array'){guard(Array.isArray(value)&&value.length>0&&value.length<=500);value.forEach(t=>validate(t,r.items))}
  else if(r.type==='integer')guard(Number.isSafeInteger(value))
  else if(Array.isArray(r.type))guard(value===null||typeof value==='string')
  else guard(typeof value===r.type)
 }
}
export function execute(path,name,args){
 const spec=tools.find(t=>t.name===name)
 guard(spec&&Buffer.byteLength(JSON.stringify(args))<=262144)
 validate(args,spec.inputSchema)
 guard(existsSync(path),'请先启动 ToDoFlow Next')
 const db=new DatabaseSync(path)
 try{
  db.exec('PRAGMA busy_timeout=4000;BEGIN IMMEDIATE')
  guard(db.prepare("SELECT value FROM settings WHERE key='agent-enabled'").get()?.value==='true','请先在 AI 中开启本机 Agent 连接')
  const rec=db.prepare('SELECT revision,payload FROM workspace WHERE id=1').get()
  guard(rec,'请先打开主窗口')
  const items=JSON.parse(rec.payload)
  checkItems(items)
  const t=tree(items)
  const parent=args.parent_id?.toLowerCase()??null
  if(parent!==null)guard(parent&&t.active(parent),'上级不存在')
  if(name==='todo_list'){
   const query=args.query?.toLowerCase(),limit=args.limit??50,offset=args.offset??0
   guard(limit>=1&&limit<=100&&offset>=0)
   const result=t.rows.filter(n=>{
    if(!t.active(n.id)||parent&&n.parent!==parent)return false
    if(!query&&!parent&&!args.due&&n.parent)return false
    if(query&&!n.title.toLowerCase().includes(query))return false
    if(!args.due)return true
    if(args.due==='none')return !n.deadline
    if(!n.deadline||n.done)return false
    if(args.due==='today')return n.deadline.startsWith(today())
    return args.due==='overdue'?deadline(n.deadline).late:n.deadline.slice(0,10)>today()
   })
   return {ok:true,total:result.length,items:result.slice(offset,offset+limit).map(n=>({id:n.id,parent_id:n.parent,title:n.title,done:n.done,paused:n.paused,deadline:n.deadline,...args.include_notes?{note:n.note}:{}}))}
  }
  let next,reply
  if(name==='todo_create'){
   guard(args.request_id.trim()&&args.request_id.length<=200)
   db.exec('CREATE TABLE IF NOT EXISTS receipts(key TEXT PRIMARY KEY,digest TEXT,result TEXT)')
   const digest=createHash('sha256').update(JSON.stringify(args)).digest('hex')
   const receipt=db.prepare('SELECT * FROM receipts WHERE key=?').get(args.request_id)
   if(receipt){guard(receipt.digest===digest,'请求编号已被其他内容使用');return {...JSON.parse(receipt.result),replayed:true}}
   const stack=[],rows=[]
   for(const a of args.items){
    const l=a.level??1
    guard(l>=1&&l<=10&&l<=stack.length+1,'层级不连续')
    const n=make(a.title,l===1?parent:stack[l-2],{note:a.note||'',deadline:a.deadline??null})
    stack.length=l-1;stack.push(n.id);rows.push(n)
   }
   next=change(items,{kind:'create',rows})
   reply={ok:true,count:rows.length,ids:rows.map(n=>n.id)}
   db.prepare('INSERT INTO receipts VALUES(?,?,?)').run(args.request_id,digest,JSON.stringify(reply))
  }else{
   const id=args.id.toLowerCase()
   guard(id&&t.active(id),'未找到事项')
   if(name==='todo_delete'){
    next=change(items,{kind:'remove',id});reply={ok:true,id,count:1+t.below(id).length}
   }else{
    const {done,id:_,...patch}=args
    guard(Object.keys(args).length>1)
    next=change(items,{kind:'edit',id,patch})
    if(done!==undefined&&done!==t.index.get(id).done)next=change(next,{kind:'toggle',id})
    reply={ok:true,id}
   }
  }
  const op=randomUUID()
  changeBody(next,rec.revision,op)
  db.prepare('UPDATE workspace SET revision=revision+1,payload=?,last_op=?,changed_ms=? WHERE id=1').run(JSON.stringify(next),op,Date.now())
  db.exec('COMMIT')
  return reply
 }finally{db.close()}
}

if(import.meta.main){
 const pos=process.argv.indexOf('--db'),path=process.argv[pos+1]
 guard(pos>=2&&path,'必须指定 --db')
 const tool=process.argv[pos+2]
 if(tool){
   try{
     if(tool==='tools')console.log(JSON.stringify(tools))
     else if(tool==='status')console.log(JSON.stringify({ok:existsSync(path)}))
     else{
       let raw=''
       for await(const chunk of process.stdin){raw+=chunk;guard(raw.length<=262144)}
       console.log(JSON.stringify(execute(path,tool,JSON.parse(raw||'{}'))))
     }
   }catch(e){console.error(e.message);process.exitCode=1}
 }else{
 const send=msg=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',...msg})+'\n')
 for await(const line of createInterface({input:process.stdin})){
  let id=null
  try{
   const msg=JSON.parse(line);id=msg.id
   if(id===undefined)continue
   if(msg.method==='initialize')send({id,result:{protocolVersion:msg.params?.protocolVersion||'2024-11-05',capabilities:{tools:{}},serverInfo:{name:'todoflow-next',version:'0.1.0'}}})
   else if(msg.method==='tools/list')send({id,result:{tools}})
   else if(msg.method==='ping')send({id,result:{}})
   else if(msg.method==='tools/call'){
     try{
       const reply=execute(path,msg.params.name,msg.params.arguments??{})
       send({id,result:{content:[{type:'text',text:JSON.stringify(reply)}]}})
     }catch(e){send({id,result:{isError:true,content:[{type:'text',text:e.message}]}})}
   }else send({id,error:{code:-32601,message:'Unknown method'}})
  }catch{send({id,error:{code:-32700,message:'Invalid JSON'}})}
 }
}

}

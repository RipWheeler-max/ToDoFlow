(()=>{
'use strict'
const $=id=>document.getElementById(id)
const data=JSON.parse($('snapshot').textContent),local=location.protocol==='file:'
const names=['概览','版本与升级','使用与留存','云端服务','费用与额度'],titles=['运营概览','版本与升级','使用与留存','云端服务','费用与额度']
const colors=['#1c60ff','#6757ef','#00aaa3','#f59b28'],platforms=['Android','Windows','macOS']
let days=30,tab=0,rows=[],assets=data.assets||null,ghAt=data.ghAt
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const fmt=x=>Number.isFinite(x)?x.toLocaleString('zh-CN'):'—'
const pct=(n,t)=>t>0&&Number.isFinite(n)?(100*n/t).toFixed(1)+'%':'—'
const sum=(a,k='n')=>a?.reduce((n,r)=>n+r[k],0)
const pill=(s,c='')=>'<span class="pill '+c+'">'+esc(s)+'</span>'
const stamp=t=>t?new Date(t).toLocaleString('zh-CN',{hour12:false}):'未接入'
const bar=(n,t,i=0)=>'<div class="bar"><i style="background:'+colors[i%4]+';width:'+Math.min(100,t>0?n*100/t:0)+'%"></i></div>'
const empty=(msg,cls='')=>'<div class="empty '+cls+'"><span>'+msg+'</span></div>'
const section=(title,content,hint='')=>'<section><h2>'+title+'</h2>'+(hint?'<p class="sub">'+hint+'</p>':'')+content+'</section>'
const icons=['M3 4h18v12H3z M1 20h22','M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M2 21v-2a7 6 0 0 1 14 0v2 M16 3q7 3 0 8 M18 14q5 1 4 7','M12 2v13 M6 9l6 6 6-6 M3 16v5h18v-5','M12 17V7m-4 4 4-4 4 4 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0']
function cards(list){return '<div class="cards">'+list.map(([title,n,h],i)=>'<div class="cell"><div class="label"><svg class="icon" viewBox="0 0 24 24" fill="none" stroke="'+colors[[2,1,0,3][i]]+'" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[i]+'"/></svg>'+title+'</div><strong>'+fmt(n)+'</strong><small>'+h+'</small></div>').join('')+'</div>'}
function table(title,headers,items,hint='',no='所选时段暂无记录'){
 rows.push([title],headers,...items.map(r=>r.map(c=>Array.isArray(c)?c[0]:c)),[])
 return section(title,items.length?'<div class="scroll"><table><thead><tr>'+headers.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+items.map(r=>'<tr>'+r.map(c=>'<td>'+(Array.isArray(c)?c[1]:esc(c??'—'))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':empty(no),hint)
}
function trend(r){
 if(!r||(!r.daily.length&&!r.accounts.length))return empty('等待首批设备或云账号活动','chart')
 const lines=[r.daily,r.accounts].map(list=>Object.fromEntries(list.map(i=>[i.day,i.n])))
 const labels=Array.from({length:days},(_,i)=>new Date(Date.parse(r.from)+i*86400000).toISOString().slice(0,10))
 const max=Math.max(4,...lines.flatMap(x=>Object.values(x))),top=Math.ceil(max/4)*4
 let out='<svg class="chart" viewBox="0 0 690 222" role="img" aria-label="设备与账号按日趋势">'
 for(let i=0;i<=4;i++)out+='<path stroke="#e8eef5" d="M54 '+(15+42*i)+'h610"/><text text-anchor="end" x="44" y="'+(20+42*i)+'">'+fmt(top*(4-i)/4)+'</text>'
 const X=i=>54+i*610/(days-1),Y=n=>183-168*n/top
 for(let j=0;j<2;j++){
  const points=labels.map((d,i)=>[X(i),Y(lines[j][d]||0)])
  out+='<polyline fill="none" stroke="'+colors[j*2]+'" stroke-width="2.6" stroke-linejoin="round" points="'+points.map(p=>p.join(',')).join(' ')+'"/>'
 }
 rows.push(['UTC 日期','活跃设备','活跃账号'])
 labels.forEach((d,i)=>{
  const vals=lines.map(l=>l[d]||0)
  rows.push([d,...vals])
  if(i%Math.ceil((days-1)/6)===0||i===days-1)out+='<text text-anchor="middle" x="'+X(i)+'" y="211">'+d.slice(5)+'</text>'
  out+='<rect fill="transparent" x="'+(X(i)-305/(days-1))+'" y="6" width="'+610/(days-1)+'" height="184"><title>'+d+'　设备 '+vals[0]+'　账号 '+vals[1]+'</title></rect>'
 })
 return out+'</svg>'
}
function distribution(list,n){
 if(!list?.length)return empty('等待首批设备上报')
 return platforms.map((p,i)=>{const v=sum(list.filter(x=>x.platform===p));return '<div class="platform"><div class="row"><b>'+p+'　<small>'+pct(v,n)+'</small></b><b>'+fmt(v)+'</b></div>'+bar(v,n,i)+'</div>'}).join('')
}
function quotas(r){
 const q={...data.usage,databaseMB:r?.databaseMB??data.usage?.databaseMB},snap=data.sites||{},today=new Date().toISOString().slice(0,10)
 const current=data.at?.slice(0,10)===today
 const limits=[
 ['Workers 请求',current?q.requests:null,100000,'次 / UTC 日','Cloudflare 账号'],
 ['D1 读取',current?q.reads:null,5000000,'行 / UTC 日','Cloudflare 账号'],
 ['D1 写入',current?q.writes:null,100000,'行 / UTC 日','Cloudflare 账号'],
 ['D1 单库',current?q.databaseMB:null,500,'MB','独立免费版'],
 ['邮箱验证',current?q.verify:null,1000,'封 / 日','Firebase Spark'],
 ['重置密码',current?q.reset:null,150,'封 / 日','Firebase Spark'],
 ['Sites 托管',data.at?.slice(0,7)===today.slice(0,7)?snap.credits:null,125,'积分 / 月','Plus 全账号共享']]
 const end='2027-01-31',remain=Math.round((Date.parse(end)-Date.parse(today))/86400000)
 const note=remain>=0?'官方计划免费托管至 '+end+'，距结束 '+remain+' 天。':'免费期计划日期已过，请先核实实际账单。'
 return section('托管费用时间线','<div class="note">'+note+' 2027-02-01 起计划对超额用量收费。规则核对日 2026-12-21。</div><p class="sub">Sites 每个带存储的站点或自定义域名约 25 积分 / 月，每 10 万次请求约 15 积分，数据库每 GiB 月约 150 积分。自有 Cloudflare 和 Sites 分别核算，免费额度不可叠加。</p>')+
 table('服务用量与预警',['项目','已用','免费上限','使用率','状态','范围'],limits.map(([name,v,cap,u,scope])=>{
 const k=v/cap,s=!Number.isFinite(v)?'未接入或已过期':k>=1?'超限或耗尽':k>=.95?'紧急':k>=.85?'警告':k>=.7?'留意':'正常'
 return [name,fmt(v),fmt(cap)+' '+u,pct(v,cap),[s,pill(s,!Number.isFinite(v)?'':k>=.95?'bad':k>=.7?'warn':'ok')],scope]
 }),'预警线 70% · 85% · 95% · 100%。未接入或跨期的指标显示为破折号。限额按免费方案估算，实际账单以平台控制台为准。')+
 section('官方用量与定价','<p class="sub"><a target="_blank" rel="noopener" href="https://learn.chatgpt.com/docs/sites/usage-and-cost">ChatGPT Sites</a>　<a target="_blank" rel="noopener" href="https://dash.cloudflare.com/">Cloudflare 控制台</a>　<a target="_blank" rel="noopener" href="https://firebase.google.com/docs/auth/limits">Firebase 限额</a>　<a target="_blank" rel="noopener" href="https://github.com/RipWheeler-max/ToDoFlow/releases">GitHub Releases</a></p>')
}
function render(){
 rows=[]
 const r=data.ranges?.[days],a=assets,t=r?.total||data.total||{},v=r?.versions||[],n=sum(v)
 const count=k=>r?sum(r.metrics.filter(x=>x.metric===k),'total'):null
 const downloads=sum(a),last=r?.daily.find(x=>x.day===r.until)?.n
 $('leave').hidden=local
 $('guard').textContent=local?'本机私有':'仅所有者'
 $('nav').innerHTML=names.map((name,i)=>'<button class="'+(i===tab?'on':'')+'" aria-pressed="'+(i===tab)+'">'+name+'</button>').join('')
 $('range').innerHTML=[7,30,90].map(x=>'<button class="'+(x===days?'on':'')+'" aria-pressed="'+(x===days)+'">'+x+' 天</button>').join('')
 $('range').style.display=tab===4?'none':'flex'
 $('title').textContent=titles[tab]
 $('source').textContent=(r?r.from+' 至 '+r.until+' · UTC · ':'')+'云端快照 '+stamp(data.at)+'　·　GitHub '+stamp(ghAt)
 const versionTable=()=>table('活跃版本分布',['版本','平台','活跃设备','占比','百分比'],v.map(x=>[x.version,x.platform,x.n,[pct(x.n,n),bar(x.n,n)],pct(x.n,n)]),'每台设备按时段内最后一次上报归属一个版本。','尚无版本上报。旧版下载次数不能推算安装量。')
 const ghTable=()=>table('安装包下载 · GitHub 累计',['发布版本',...platforms.slice(0,3),'合计'],[...new Set(a?.map(x=>x.version))].map(ver=>{
 const group=a.filter(x=>x.version===ver)
 return [ver,...platforms.slice(0,3).map(p=>group.find(x=>x.platform===p)?.n??null),sum(group)]
 }),'包含预览测试和重复下载，排除校验文件及源码包。此表不受天数筛选影响。','未取到发布记录')
 let html=''
 if(tab===0){
 html=cards([['当日活跃设备',r?last||0:null,'自愿上报 · 安装去重'],[days+' 天活跃账号',r?.active,'有效同步账号'],['安装包下载',downloads,'GitHub 历史累计'],['已升级设备',r?.upgrades,days+' 天内观察到升级']])
 html+='<div class="split">'+section('活跃趋势',trend(r),'<span class="dot" style="background:#1c60ff"></span>设备 <span class="dot" style="background:#00aaa3"></span>账号')+section('平台分布',distribution(v.length?v:a,v.length?n:downloads),v.length?'按活跃设备':'按 GitHub 累计下载')+'</div>'+(v.length?versionTable():ghTable())
 }else if(tab===1){
 html=ghTable()+versionTable()+table('版本迁移',['平台','上次观察','本次观察','类型','设备数'],(r?.changes||[]).map(x=>[x.platform,x.previous,x.version,x.direction,x.n]),'同一安装当天多次变更只保留最后一次跨版本变化。')+table('官网安装包点击',['UTC 日期','版本','平台','点击次数'],(r?.metrics||[]).filter(x=>x.metric==='download_click').map(x=>[x.day,x.version,x.platform,x.total]),'用户点击下载链接，不能证明文件已保存。')
 }else if(tab===2){
 html=section('每日活跃趋势',trend(r),'蓝色为活跃设备，绿色为活跃账号。')+table('留存队列',['首次观察日','新增设备','次日','第 7 天','第 30 天'],(r?.retention||[]).map(c=>[c.first,c.n,...[1,7,30].map(i=>Date.parse(c.first)+i*86400000>=Date.parse(r.until)?'未到期':pct(c['d'+i],c.n))]),'首次观察按保留的 180 天记录计算。到期当日结束后计入留存。')+table('逐日统计',['日期','设备','账号','初次观察'],[...new Set([...(r?.daily||[]),...(r?.accounts||[])].map(x=>x.day))].sort().reverse().map(d=>[d,r.daily.find(x=>x.day===d)?.n||0,r.accounts.find(x=>x.day===d)?.n||0,r.retention.find(x=>x.first===d)?.n||0]))
 }else if(tab===3){
 html=cards([['已验证账号',t.verified,'Firebase 关联'],['旧邮箱账号',t.legacy,'含历史测试'],['清单空间',t.spaces,'含清空版本标记'],['有效授权',t.grants,'会话及授权记录']])+table('同步记录',['类别',days+' 天内次数'],[['打开清单',count('open')],['拉取其他设备的修改',count('pull')],['成功提交请求',count('write')],['版本冲突',count('conflict')],['其他同步错误',count('sync_error')]],'排除无变更的轮询。请求重试可能重复计数。')
 }else html=quotas(r)
 $('view').innerHTML=html
 $('foot').textContent=(r?'设备数据只包括同意上报的安装。':'本机快照尚未接入客户端统计。破折号代表缺失，不能按零解读。')+' 同一人可能使用多台设备。刷新仅更新 GitHub 公开计数，云端数据需重新获取所有者快照。'
}
function switcher(id,fn){$(id).onclick=e=>{const i=[...$(id).children].indexOf(e.target);if(i>=0){fn(i);render()}}}
switcher('nav',i=>tab=i);switcher('range',i=>days=[7,30,90][i])
$('export').onclick=()=>{
 const csv=[['ToDoFlow',titles[tab],days+'天',data.at||'未接入',ghAt||'未接入'],...rows].map(row=>row.map(c=>{let s=String(c??'');if(/^[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}).join(',')).join('\r\n')
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}));a.download='ToDoFlow-'+names[tab]+'-'+days+'d.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
async function refresh(){
 $('refresh').disabled=true;$('status').textContent='正在读取 GitHub'
 try{
  const next=[]
  for(let page=1;page<=10;page++){
   const res=await fetch('https://api.github.com/repos/RipWheeler-max/ToDoFlow/releases?per_page=100&page='+page,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(9000)})
   if(!res.ok)throw Error()
   const batch=await res.json()
   for(const r of batch)if(!r.draft&&r.published_at)for(const a of r.assets){
    const m=/^ToDoFlow-(Android|Windows-x64|macOS-arm64)-(\d+\.\d+\.\d+)\.(apk|zip)$/.exec(a.name)
    if(m&&a.state==='uploaded'&&Number.isSafeInteger(a.download_count))next.push({version:m[2],platform:m[1].split('-')[0],n:a.download_count})
   }
   if(batch.length<100)break
   if(page===10)throw Error()
  }
  assets=next;ghAt=new Date().toISOString();$('status').textContent='已刷新';render()
 }catch{$('status').textContent='刷新失败，保留原快照'}finally{$('refresh').disabled=false}
}
$('refresh').onclick=refresh;render();if(!assets)void refresh()
})()

'use strict'
const $=s=>document.querySelector(s)
const board=$('#board'), edit=$('#edit'), find=$('#find')
const colors=['#3898fa','#9771eb','#147aff','#16be75','#ffad12','#ff5972','#706cff']
function node(tag,cls='',text=''){
  const el=document.createElement(tag)
  el.className=cls
  el.textContent=text
  return el
}
function icon(id){
  const ns='http://www.w3.org/2000/svg'
  const svg=document.createElementNS(ns,'svg'), use=document.createElementNS(ns,'use')
  use.setAttribute('href','#'+id)
  svg.setAttribute('aria-hidden','true')
  svg.append(use)
  return svg
}
const item=(name,children=[],done=false)=>({name,children,done})
const leaves=names=>names.split('|').map(n=>item(n))
function examples(){
  const z=[
    ['工作计划','整理周报|周三例会|更新项目排期|客户回访|跟进需求|归档文档'],
    ['产品迭代','收集反馈|原型设计|准备素材|功能开发|性能测试|修复问题|撰写指南|整理更新记录|打包|发布|用户回访|复盘'],
    ['夏日旅行','确定行程|预订交通|预订住宿|行前准备|旅行清单|当地游玩|旅行预算'],
    ['阅读学习','选书|整理书单|制定阅读计划|摘录笔记|每月复盘'],
    ['健康生活','准备早餐|补充水果|跑步|早睡'],
    ['家庭事务','整理书房|清洗空调|采购日用品'],
    ['个人待办','取快递|修理相机|备份照片|还书|寄明信片|修剪绿植|更换灯泡']
  ].map(([name,rows])=>item(name,leaves(rows)))
  const trip=z[2].children
  ;['确认出行日期|规划城市路线','订机票|订高铁票','比较位置|确认入住时间','办理签证（如需）|检查证件（身份证、护照）|购买旅行保险|准备常用药品|整理行李|下载离线地图|兑换当地货币|确认手机漫游 / 流量','衣物|充电器|洗漱用品','逛市集|参观博物馆','交通|住宿|餐饮'].forEach((names,i)=>{trip[i].children=leaves(names)})
  trip.slice(0,2).forEach(t=>{t.done=true;t.children.forEach(k=>k.done=true)})
  trip[3].children.slice(0,2).forEach(t=>t.done=true)
  z[0].children[0].children=leaves('汇总进度|列出下周重点')
  z[1].children[0].children=leaves('访谈用户|整理需求')
  return z
}
let projects=examples(), selected=[2,3], editing=0
const path=()=>[item('我的项目',projects),projects[selected[0]],projects[selected[0]]?.children[selected[1]]]
function draw(focusLevel){
  const previous=Array.from(board.querySelectorAll('.rows'),e=>e.scrollTop)
  board.replaceChildren()
  path().forEach((parent,level)=>{
    if(!parent)return
    const panel=node('div','panel'), h=node('h3'), add=node('button'), rows=node('div','rows')
    if(level)h.append(icon('folder'))
    add.dataset.add=String(level)
    add.setAttribute('aria-label','添加到'+parent.name)
    add.append(icon('add'))
    h.append(node('span','',parent.name),add)
    panel.append(h,rows)
    if(!parent.children.length)rows.append(node('p','empty','点右上角加号，添加子任务'))
    parent.children.forEach((entry,i)=>{
      const active=level<2&&i===selected[level]
      const r=node('div','row'+(!level?' project':'')+(active?' active':'')+(entry.done?' done':''))
      const name=node('button','name',entry.name)
      name.title=entry.name
      if(level===0){
        const folder=icon('folder')
        folder.style.color=colors[i%colors.length]
        r.append(folder)
      }else{
        const toggle=node('button','toggle')
        function update(){
          r.classList.toggle('done',entry.done)
          toggle.setAttribute('aria-label',(entry.done?'重新打开':'完成')+entry.name)
          toggle.setAttribute('aria-pressed',String(entry.done))
        }
        update()
        toggle.onclick=e=>{e.stopPropagation();entry.done=!entry.done;update()}
        r.append(toggle)
      }
      r.append(name)
      if(level===0)r.append(node('small','',String(entry.children.length)))
      if(level===1)r.append(node('span','chev'))
      if(level<2)name.setAttribute('aria-pressed',String(active))
      r.onclick=()=>{
        if(level===2){r.querySelector('.toggle').click();return}
        if(level===0)selected=[i,0]
        else selected[1]=i
        draw(level+1)
      }
      rows.append(r)
    })
    board.append(panel)
    rows.scrollTop=level>=focusLevel?0:previous[level]||0
  })
  if(focusLevel!==undefined&&board.scrollWidth>board.clientWidth){
    board.scrollTo({left:focusLevel===2?board.scrollWidth:0,behavior:'smooth'})
  }
}
document.querySelectorAll('dialog').forEach(d=>{
  const close=node('button','close','×')
  close.setAttribute('aria-label','关闭')
  close.onclick=()=>d.close()
  d.prepend(close)
  d.addEventListener('click',e=>{
    const rect=d.getBoundingClientRect()
    if(e.target===d&&(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom))d.close()
  })
})
document.addEventListener('click',e=>{
  const b=e.target.closest('button')
  if(!b)return
  if(b.dataset.open)document.getElementById(b.dataset.open).showModal()
  if(b.dataset.add!==undefined){
    editing=Number(b.dataset.add)
    $('#edit h2').textContent=editing?'添加示例任务':'新建示例项目'
    $('#edit input').value=''
    edit.showModal()
    $('#edit input').focus()
  }
})
$('#edit form').onsubmit=e=>{
  e.preventDefault()
  const text=$('#edit input').value.trim()
  if(!text)return
  path()[editing].children.unshift(item(text))
  if(!editing)selected=[0,0]
  if(editing===1)selected[1]=0
  edit.close()
  draw(editing)
}
$('#reset').onclick=()=>{projects=examples();selected=[2,3];draw(0);$('#about').close()}
function results(){
  const list=$('#results'), q=$('#find input').value.trim().toLowerCase()
  list.replaceChildren()
  function match(n,branch,names){
    const label=[...names,n.name]
    if(n.name.toLowerCase().includes(q)&&(q||!names.length)){
      const b=node('button','',label.join(' › '))
      b.onclick=()=>{
        selected=[branch[0],branch[1]||0]
        find.close();draw(branch.length-1)
        const r=board.children[branch.length-1].querySelector('.rows').children[branch.at(-1)]
        r.querySelector('.name').focus()
      }
      list.append(b)
    }
    n.children.forEach((v,i)=>match(v,[...branch,i],label))
  }
  projects.forEach((n,i)=>match(n,[i],[]))
  if(!list.children.length)list.append(node('p','','没有匹配的示例'))
}
$('#search').onclick=()=>{$('#find input').value='';results();find.showModal();$('#find input').focus()}
$('#find input').oninput=results
draw()

// Keep the download independent of reporting. A link click is not an installation.
for(const link of document.querySelectorAll('a.download')){
  link.addEventListener('click',event=>{
    if(!event.isTrusted||event.defaultPrevented||location.protocol!=='https:')return
    const file=link.getAttribute('href')?.split('/').pop()
    const match=/^ToDoFlow-(Windows-x64|macOS-arm64|Android)-(\d+\.\d+\.\d+)\.(?:zip|apk)$/.exec(file||'')
    const target=document.getElementById('cloud-login')
    if(!match||!target)return
    const body=JSON.stringify({platform:match[1].split('-')[0],version:match[2]})
    void fetch(new URL('/v1/download',target.href),{
      method:'POST',body,mode:'no-cors',credentials:'omit',redirect:'error',keepalive:true,
      referrerPolicy:'strict-origin'
    }).catch(()=>{})
  })
}

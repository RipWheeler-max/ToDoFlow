import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {dashboard} from './build.mjs'

const app=readFileSync(new URL('app.js',import.meta.url),'utf8')
function mount(data){
 const ui={}
 const html=dashboard(data)
 for(const [,id] of html.matchAll(/id="([a-z]+)"/g))ui[id]={style:{},children:Array.from({length:5},()=>({}))}
 ui.snapshot.textContent=html.split('application/json">')[1].split('</script>')[0]
 const document={getElementById:id=>ui[id]}
 runInNewContext(app,{document,location:{protocol:'file:'}})
 return {ui,tab(i){ui.nav.onclick({target:ui.nav.children[i]});return ui.view.innerHTML}}
}
test('未接入的用量显示为缺失，GitHub 累计次数与活跃安装分开显示',()=>{
 const {tab,ui}=mount({assets:[{platform:'Android',version:'0.3.3',n:6}]})
 assert.ok(ui.leave.hidden)
 assert.match(tab(0),/等待首批设备/)
 assert.match(tab(0),/按 GitHub 累计下载/)
 assert.match(tab(1),/尚无版本上报/)
 assert.match(tab(2),/暂无记录/)
 assert.match(tab(3),/已验证账号/)
 assert.match(tab(4),/未接入或已过期/)
})
test('运营页面按时段切换，统计缺失、升级、留存和额度预警分开处理',()=>{
 const at=new Date().toISOString(),until=at.slice(0,10)
 const r={from:until,until,versions:[{platform:'Windows',version:'0.4.0',n:4}],upgrades:3,
   daily:[{day:until,n:4}],accounts:[{day:until,n:2}],metrics:[{day:until,metric:'download_click',version:'0.4.0',platform:'Windows',total:5}],
   active:2,retention:[{first:until,n:4,d1:0,d7:0,d30:0}],total:{verified:8},changes:[]}
 const {tab,ui}=mount({at,assets:[],usage:{requests:96000,writes:86000,reads:3500000},ranges:{30:r,7:{...r,active:1}}})
 assert.match(tab(0),/按活跃设备/)
 ui.range.onclick({target:ui.range.children[0]})
 assert.match(ui.view.innerHTML,/7 天活跃账号<\/div><strong>1</)
 assert.match(tab(1),/0.4.0/)
 assert.match(tab(2),/未到期/)
 assert.match(tab(3),/已验证账号<\/div><strong>8</)
 for(const s of ['紧急','警告','留意'])assert.ok(tab(4).includes(s))
})
test('离线报表内联数据不能终止 JSON 脚本块',()=>{
 assert.ok(!dashboard({note:'</script><script>bad()'}).includes('<script>bad()'))
})

import {emailCredential,loginError} from './email.mjs'
const get=id=>document.getElementById(id)
const form=get('emailLogin'),submit=get('submit'),error=get('error'),change=get('change')
const busy=state=>{submit.disabled=state;change.disabled=state}
let create=false
change.addEventListener('click',()=>{
 create=!create
 get('heading').textContent=create?'注册云清单':'登录云清单'
 get('confirm').hidden=!create
 get('again').required=create
 get('password').placeholder=create?'设置至少 6 位的独立密码':'请输入 ToDoFlow 密码'
 get('password').autocomplete=create?'new-password':'current-password'
 get('password').value=get('again').value=error.textContent=''
 get('notice').hidden=!create
 submit.textContent=create?'注册并进入云清单':'邮箱登录'
 change.textContent=create?'已有账号，返回登录':'第一次使用？注册账号'
})
form.addEventListener('submit',async event=>{
 event.preventDefault()
 if(submit.disabled)return
 if(create&&get('again').value!==get('password').value){error.textContent='两次输入的密码不一致';return}
 busy(true);error.textContent=''
 const title=submit.textContent
 submit.textContent=create?'正在注册…':'正在登录…'
 try{
   const data=await emailCredential(get('email').value,get('password').value)
   const response=await fetch('/v1/auth/'+(create?'register':'login'),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...data,client:'web'}),credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)})
   if(!response.ok){error.textContent=loginError(response.status);return}
   const {token,space}=await response.json()
   if(!/^tfw_[0-9a-f]{64}$/.test(token)||!/^[0-9a-f]{64}$/.test(space))throw Error()
   sessionStorage.setItem('tf.email.session',token)
   sessionStorage.setItem('tf.email.space',space)
   get('password').value=get('again').value=''
   location.replace('/app')
 }catch(e){error.textContent=e.message?.startsWith('请')?e.message:'登录暂时不可用，请检查网络或浏览器设置'}
 finally{busy(false);submit.textContent=title}
})

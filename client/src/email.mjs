// Only the ToDoFlow-specific credential crosses TLS. Treat it as a password.
// Keep v1 parameters stable across native and browser clients.
export function normalizeEmail(address){
 return typeof address==='string'?address.trim().toLowerCase():''
}
export function validEmailAddress(address){
 const email=normalizeEmail(address)
 if(email.length<3||email.length>254||email.includes('..')||/[\u0000-\u001f\u007f\s]/.test(email))return false
 const parts=email.split('@')
 if(parts.length!==2)return false
 const [local,domain]=parts
 return !!local&&!local.startsWith('.')&&!local.endsWith('.')&&
   /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(domain)
}
export async function emailCredential(address,password){
 const email=normalizeEmail(address)
 if(!validEmailAddress(email))throw Error('请输入有效的邮箱地址。')
 if(Array.from(password).length<6||password.length>128||!password.trim())throw Error('请设置 6 至 128 位的非空密码。')
 if(!globalThis.crypto?.subtle)throw Error('当前系统缺少安全登录组件，请更新浏览器或系统 WebView。')
 const bytes=new TextEncoder()
 const input=await crypto.subtle.importKey('raw',bytes.encode(password),'PBKDF2',false,['deriveBits'])
 const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt:bytes.encode('todoflow:email:v1:'+email)},input,256)
 const proof=Array.from(new Uint8Array(bits),n=>n.toString(16).padStart(2,'0')).join('')
 return {email,proof}
}
const errorTexts={
 email_exists:'该邮箱已注册，请切换到「邮箱登录」。',
 account_not_found:'该邮箱尚未注册，请先切换到「邮箱注册」。',
 invalid_login:'邮箱或密码不正确，也可改用验证码登录或忘记密码。',
 invalid_code:'验证码错误、已过期或已使用，请检查后重试。',
 mail_disabled:'邮箱验证码服务尚未启用，请联系维护者完成发信配置。',
 mail_unavailable:'验证码邮件发送失败，请稍后重试。',
 later:'操作频繁，请稍后再试。',
 format:'请检查邮箱、密码和验证码格式。',
 cross_origin:'请求来源不受信任，请刷新页面重试。',
 too_large:'请求内容过长。'
}
export function authErrorText(code,status=0){
 if(code&&Object.hasOwn(errorTexts,code))return errorTexts[code]
 return loginError(status)
}
export function loginError(status){
 if(status===429)return '操作频繁，请稍后再试。'
 if(status===404)return '该邮箱尚未注册，请先切换到「邮箱注册」。'
 if(status===401)return '邮箱、密码或验证码不正确，请检查后重试。'
 if(status===409)return '该邮箱已注册，请切换到「邮箱登录」。'
 if(status===503)return '服务暂不可用，请稍后重试。'
 if(status===400)return '请检查邮箱、密码和验证码格式。'
 return '无法连接登录服务，请检查网络后重试。'
}

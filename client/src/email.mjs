// Only the ToDoFlow-specific credential crosses TLS. Treat it as a password.
// Keep v1 parameters stable across native and browser clients.
export async function emailCredential(address,password){
 const email=address.trim().toLowerCase()
 if(!/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email)||email.length>254)throw Error('请填写完整的邮箱地址')
 if(Array.from(password).length<6||password.length>128||!password.trim())throw Error('请使用 6 至 128 位 ToDoFlow 专用密码')
 if(!globalThis.crypto?.subtle)throw Error('当前系统缺少安全登录组件，请更新浏览器或系统 WebView')
 const bytes=new TextEncoder()
 const input=await crypto.subtle.importKey('raw',bytes.encode(password),'PBKDF2',false,['deriveBits'])
 const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt:bytes.encode('todoflow:email:v1:'+email)},input,256)
 const proof=Array.from(new Uint8Array(bits),n=>n.toString(16).padStart(2,'0')).join('')
 return {email,proof}
}
export function loginError(status){
 if(status===429)return '尝试较多，请在 10 分钟后重试'
 if(status===401)return '邮箱或密码不正确，请检查后重试'
 if(status===409)return '无法注册，请核对地址。如果刚才注册超时，可用相同密码尝试登录'
 if(status===400)return '请检查邮箱和密码格式'
 return '暂时无法连接云清单，请稍后重试'
}

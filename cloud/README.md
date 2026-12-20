# ToDoFlow 云清单

[打开公众云清单](https://todoflow-cloud.teal-quail-5634.chatgpt.site/) · [隐私说明](https://todoflow-cloud.teal-quail-5634.chatgpt.site/privacy)

## 访问与存储

官网只负责介绍和下载。公众云清单使用独立的 Cloudflare Worker 与 D1 数据库，访客可查看登录页和隐私说明。通过 OpenAI 的 ChatGPT 登录页输入邮箱或选择 Google。应用不接收 OpenAI 密码。独立的所有者私有部署继续保留，与公众站点的数据库、站点身份及权限相互独立。

- 浏览器每次访问数据都需要有效的平台身份。Worker 从平台身份派生数据行标识。页面空间标识只用于发现登录变化，不能用来证明身份。仅可在有可信身份网关的托管环境中使用此入口，切勿直接部署到信任外部请求头的普通 HTTP 服务。
- Windows、macOS 与 Android 0.3.1 使用设备密钥。Windows 和 macOS 0.3.0 仍可通过服务地址和设备密钥连接。用户可在登录后创建 7 天的设备授权，最多 8 台。服务端保存摘要、名称、标识以及到期时间。设备可读写对应账号的清单，不能申请新授权、管理设备或清空整个账号。
- 修改使用原子版本检查，重复请求不会重复提交。新客户端将本机偏好和未提交草稿按云端返回的账号空间分开。清空会检查最新版本、移除清单内容、撤销设备密钥及清除当前浏览器的相关偏好。保留空版本标记以拒绝旧设备的迟到写入。
- 同步内容包括任务、层级、备注、截止时间、状态和软删除记录。浏览器中的外观、图片和草稿按空间分别存储。清单没有端到端加密。请勿上传敏感信息。使用公用电脑后应退出并清除站点数据。

## 开发与回归

使用 Node.js 22.23 或更新版本。在 client 目录安装依赖后，自仓库根目录依次运行以下命令。测试只用内存数据库和独立的临时用户。

```sh
node cloud/prepare.mjs --community
node --test cloud/cloud.test.mjs
node cloud/prepare.mjs
node --test cloud/cloud.test.mjs
(cd client && npm test)
(cd client/src-tauri && cargo test --lib --locked)
```

## 发布

公众部署需在环境变量 TODOFLOW_COMMUNITY_PROJECT 中明确指定目标项目标识。执行 `node cloud/prepare.mjs --community /absolute/path/to/checkout`。私有部署不带 --community 参数，需要本机 sync/.openai/hosting.json 校验目标。两个部署均须先完成独立检出，绑定 DB 并保持各自的访问范围。

在目标工作区执行 bash scripts/build.sh 和 node scripts/validate.mjs，使用平台部署已验证的产物。不要发布本机测试用的身份模拟服务。数据库迁移只追加，不覆盖。托管凭据和签名材料请勿提交。

发布后验证匿名下载、登录跳转、未授权数据请求和数据库绑定。使用两个独立的测试账号确认双向同步、跨账号隔离和撤销行为。

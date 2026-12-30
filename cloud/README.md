# ToDoFlow 云清单 · 桌面 0.4.10 / Android 0.4.14

## 四端统一的邮箱注册与登录（新版）

网页、Windows、macOS 和 Android 全部移除 Google 登录入口，统一改用 Cloudflare D1 邮箱账号 + 6 位数字验证码（Resend 投递），不再依赖 Firebase/Google 作为普通用户登录服务。运营后台 `/?admin` 仍保持原有独立验证流程。

- **注册**：输入邮箱 → 设置 6–128 位独立密码并确认 → 点击「获取验证码」（`POST /v1/auth/email-send`，`purpose: 'register'`）→ 输入 6 位数字完成注册并登录（`POST /v1/auth/register`）。密码在客户端与服务端均经过 PBKDF2 摘要处理，D1 仅保存邮箱摘要与随机账号编号。
- **登录**：已注册账号可自由选择 **邮箱密码登录**（`POST /v1/auth/login`）或 **邮箱验证码登录**（`POST /v1/auth/email-send` `purpose: 'login'` → `POST /v1/auth/email-login`）。
- **忘记密码**：输入邮箱 → 获取 `purpose: 'reset'` 验证码 → 设置新密码（`POST /v1/auth/email-reset`），成功后自动撤销该账号原有会话并重新登录。
- **四端直连 Worker**：不再跳转系统浏览器配对，也不再直连 `gstatic.com` 或 `identitytoolkit.googleapis.com`。所有端共用同一账号空间，跨端按账号同步。

### 启用 6 位邮箱验证码（部署前准备）

- 应用已有迁移 `0006_mail_codes.sql`（如生产库尚未应用，仅执行新增迁移，不要重放历史迁移）。
- **方案 A（0 元免域名，默认推荐）：Gmail / QQ / 163 邮箱 SMTP（465 端口隐式 TLS）**
  - `SMTP_USER`：发信邮箱地址（例如 `you@gmail.com`、`you@qq.com` 或 `you@163.com`）
  - `SMTP_PASS`：邮箱生成的**应用专用密码 / SMTP 授权码**（不要填主密码；Gmail 的 16 位空格会自动去除）
  - `SMTP_HOST`：可选，默认 `smtp.gmail.com`（QQ 填 `smtp.qq.com`，163 填 `smtp.163.com`）
  - `SMTP_PORT`：可选，仅支持 `465`（强制隐式 TLS）
  - `LOGIN_MAIL_KEY`：独立随机密钥，至少 32 字节
  - `LOGIN_MAIL_ENABLED`：设为 `true`
- **方案 B（有自有域名时推荐）：Resend HTTP API**
  - `LOGIN_MAIL_FROM`：Resend 已验证域名的发件邮箱
  - `RESEND_API_KEY`：仅发信权限的 Resend API Key
  - `LOGIN_MAIL_KEY`、`LOGIN_MAIL_ENABLED=true`
  - 注：无自有域名时 Resend 免费版仅支持发给账号本人邮箱；同时配置方案 A 与 B 时优先使用 Resend。
- **不再需要** `FIREBASE_SIGNER_EMAIL` 或 `FIREBASE_SIGNER_KEY`（除非独立配置运营后台 `/?admin`）。禁止将任何密钥写入 Git、客户端、日志或对话。
- 验证码 5 分钟有效，按用途隔离（`register` / `login` / `reset`），每次最多 5 次尝试。每个邮箱 60 秒冷却、每小时最多 6 封；同一来源 10 分钟最多 20 封；全站 24 小时最多 90 封（适配 Resend 免费额度）。过期记录由每日定时任务清理。
- 未配置发信服务前，`/v1/config` 返回 `mailCode: false`，注册、验证码登录和重置密码入口会禁用获取验证码并提示尚未启用，已注册的 D1 账号仍可使用密码登录。

## 历史说明 · 原 0.4.5 开发版

Windows、Mac 和安卓此前曾共用系统浏览器 Firebase 登录页。现已改为上方四端统一的 D1 邮箱账号流程，仅 `/?admin` 运营后台保留原有 Firebase 配置。

## Android 0.4.2 登录变更（已部署）

2026 年 12 月 24 日已在现有 D1 应用 0005_android.sql，核对共 6 条迁移记录及新增的可空字段 android_profile。Worker 由 d0be78c2 更新为 c65ba178，生产流量为 100%，原数据库、限流绑定和变量名保持不变。原有接口不依赖新字段。Android 0.4.2 及以上使用 /android/login、/android/return、/v1/auth/android-login 和 /v1/auth/android-redeem。回到应用后凭本机随机值和一次性票据共同领取，三分钟有效，接受后立即删除临时记录。后台每日清理未领取的过期资料。修改服务域名时同步更新 AndroidManifest.xml 及应用链接，使用 cloud/target.mjs 检查。实际生产状态以部署记录为准。

**部署状态**　[0.4.0 云清单](https://todoflow-cloud.roguesky029.workers.dev/)已部署，正在验收。[公众服务 0.3.3](https://todoflow-cloud.teal-quail-5634.chatgpt.site/) 和[下载站](https://todoflow-next.teal-quail-5634.chatgpt.site/)仍保留。原私人同步站已取消，不再构建或部署。正式切换前先确认旧数据导出和回退路径。

## 当前生产配置

2026 年 12 月 21 日在独立账号下通过 Cloudflare 控制台部署单文件模块。Workers Free 与 Firebase Spark 未升级。D1 绑定 DB，12 月 23 日核实 11 张业务表与 d1_migrations 的 5 条记录（0000 至 0004）。所有者已通过一次性邮件验证并完成唯一绑定。项目域名已加入 Firebase 授权列表。EVENT_LIMITER 限制统计请求，每个来源每分钟 30 次。已关闭 Worker 调用日志，每天 03:17 UTC 执行过期数据清理。

下文的首次部署流程针对新环境。维护现有库时先列出待迁移文件，只执行新增部分。原有环境变量、绑定和管理员密钥须在变更前后分别核对。

## 身份与数据

- 网页通过 Firebase Web SDK 登录。服务端将 ID 令牌交给已配置项目的 Google 接口验证，核对签发者、受众、有效期、已验证邮箱和账号状态。只接受 Google 与密码登录。不要记录令牌、验证码、设备密钥或待办正文。
- 身份映射表 identity_links 把签发者和 UID 的摘要关联到随机内部账号编号。新旧登录空间隔离。不能用邮箱地址自动认领 0.3.x 空间。后续更换供应商应先验证两边身份再沿用内部编号，不能改写清单主键。
- Android 0.4.1 及旧版和桌面版只把随机挑战的摘要带到系统浏览器。用户核对两端代码后授权，应用用原随机值兑换。许可有效 3 分钟，只能使用一次。网页会话留在当前标签页，应用授权留在进程内，最长 7 天。每账号保留最新 16 个会话或授权。手工新增密钥的入口在已有 8 个有效授权时受限。
- 每次读写都按账号校验权限。清空保留空清单和递增的版本号，撤销会话和待兑换许可。设备无权创建新授权或清空账号。修改或重置 Firebase 密码不等于立即撤销现有 ToDoFlow 会话，需要时在网页设备管理中撤销。
- 清单和备注保存在 D1，未提供端到端加密。运维人员有数据库管理能力。自定义图片、窗口偏好和待发送草稿保存在设备上。不要在清单中保存密码。

## 本地验证

使用 Node.js 22.23 或以上，在 client 安装依赖后从仓库根目录运行。

```sh
node cloud/prepare.mjs
node --test cloud/*.test.mjs ops/*.test.mjs
(cd client && npm test)
(cd client/src-tauri && cargo test --lib --frozen)
```

构建产物在 cloud/generated/server/worker.js。测试用内存 SQLite，Firebase 认证响应由测试替身提供，不需要生产账号。若本地环境不允许监听端口，HTTP、TLS 和原生传输套件仍需在可联网的开发机运行。勿对生产库执行测试。

## 独立 Cloudflare 免费部署

1. 核对自有账号使用 Workers Free，Firebase 项目使用 Spark。不要添加支付方式。新建名为 todoflow-cloud 的 D1，记录数据库 ID 和账户 ID。确认同名 Worker 和数据库的归属，不能覆盖其他项目。
2. 在独立的本机环境变量文件 .owner/cloud.env 中配置 CF_ACCOUNT、D1_ID、FIREBASE_PROJECT、FIREBASE_APP、FIREBASE_KEY。后三项来自 Firebase Web 应用公开配置。不要放入服务账号私钥。生成的 cloud/wrangler.local.json 不进 Git。该脚本只生成配置，不执行远程变更。
3. 运行下列命令。先在本地试迁移，再核对远程数据库目标与待执行清单。首次上线使用新空库。迁移目录按 0000 至 0006 顺序追加，禁止覆盖历史 SQL。

```sh
node --env-file=.owner/cloud.env cloud/standalone.mjs
wrangler d1 migrations apply DB --local --config cloud/wrangler.local.json
wrangler d1 migrations list DB --remote --config cloud/wrangler.local.json
wrangler d1 migrations apply DB --remote --config cloud/wrangler.local.json
wrangler deploy --config cloud/wrangler.local.json
```

4. 将最终 Worker 主机名加入 Firebase Authentication 授权域名。验证 Google 登录、邮箱注册和重置密码。如需运营后台，在 Firebase 的电子邮件提供方开启邮件链接登录。使用 Wrangler 的 secret put 命令交互写入预留的 OWNER_EMAIL，不可放入公开配置。确认构建时的服务域名正确后，在 /?admin 申请邮件并由所有者亲自点击。首次验证时，服务端在 report_owner 唯一槽位记录该项目下的 UID 摘要。若已知原 UID，还可预置 OWNER_UID 防止首次绑定其他账号。两项均缺失时后台拒绝访问。可选的 CF_ANALYTICS_TOKEN 只用于读取账户分析，禁止写入网页、源码或日志。独立服务不要启用 TRUST_SITES_IDENTITY 或 LEGACY_EMAIL。
5. 用真实 HTTPS 来源地址设置三个客户端与下载页。地址不含路径和末尾斜杠。运行读访问检查，然后重建客户端与网页，按[发布清单](../release/README.md)验收。示例变量 TODOFLOW_ORIGIN 仅在本地填写，不能用旧的 Sites 地址。

```sh
node cloud/target.mjs --set "$TODOFLOW_ORIGIN"
node cloud/target.mjs --release
node cloud/standalone.mjs --probe
node cloud/prepare.mjs
node --test cloud/*.test.mjs ops/*.test.mjs
```

## 切换与回退

- 保留旧公开服务和导出入口。旧用户先在原账号导出 JSON，在新账号中确认备份再恢复。正常升级期间不复制旧邮箱凭据或旧会话。不要将匿名测试数据计入生产使用量。
- 迁移已验证账号时先暂停写入，私下备份身份映射与清单。用临时库检查账号数、空间数、每个空间的版本、项目编号、层级和删除标记。不要迁移设备许可。切换后先验证两账号隔离，再开放写入。
- 出现登录或权限异常，先暂停新包分发。Worker 回退到兼容现有表结构的版本，保留新库及增量。不要用旧数据库覆盖切换后的新数据。回退后重新核验登录、读取、冲突和撤销。

参考 [Firebase 身份验证](https://firebase.google.com/docs/auth/admin/verify-id-tokens)、[Web SDK](https://firebase.google.com/docs/web/learn-more)、[D1 迁移](https://developers.cloudflare.com/d1/reference/migrations/)、[Worker 配置](https://developers.cloudflare.com/workers/wrangler/configuration/)及[速率限制](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)。

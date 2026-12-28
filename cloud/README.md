# ToDoFlow 云清单 · 0.4.4 本地开发版

## 三端共用的注册与登录

Windows、Mac 和安卓都打开同一个系统浏览器登录页。Firebase 项目启用 Google 和 Email/Password 后即可使用 Google 与普通邮箱注册登录。普通邮箱无需逐家配置，用户需能收到 Firebase 发出的验证链接。注册后只在此标签页内存暂存待验证身份，点击「我已验证，继续登录」时重新向 Firebase 查询邮箱状态并刷新令牌。超过 5 分钟、点击返回或关闭标签页后，需用已验证账号重新登录。验证成功前不发放云清单会话或设备授权。原有管理员与自建服务流程独立。

## 邮箱验证码

原有 Google 和密码登录不依赖验证码服务。只有邮件配置完整且开关打开时，登录页才显示验证码入口。数字验证码由服务端生成，Resend 投递。校验成功后由服务端通过 Firebase 的邮件链接接口签发并立即兑换认证凭据，再沿用现有 Firebase 令牌校验和 UID 映射。该流程仅用于普通用户，不赋予管理权限。

- 先对比现有生产 Worker 和数据库迁移记录，在独立测试环境应用新增的 0006_mail_codes.sql。不要重放历史迁移。使用 Firebase 的单邮箱单账号配置，在现有项目启用邮件链接登录，核对授权域名。参考 [Firebase 邮件登录](https://firebase.google.com/docs/auth/web/email-link-auth) 和 [Google 身份接口](https://docs.cloud.google.com/identity-platform/docs/reference/rest/v1/accounts/sendOobCode)。
- 在 Worker 密钥设置中配置 LOGIN_MAIL_FROM（已验证域名的发件邮箱）、RESEND_API_KEY（仅发信）、LOGIN_MAIL_KEY（独立随机密钥，至少 32 字节）、FIREBASE_SIGNER_EMAIL 和 FIREBASE_SIGNER_KEY（仅允许该项目生成邮件登录链接的服务账号与 PKCS#8 私钥）。禁止写入 Git、客户端、访问日志或对话。使用 [Resend 投递 API](https://resend.com/docs/api-reference/emails/send-email)，在域名、发信权限和费用方案确认前保持关闭。
- 上述配置和测试库均就绪后，将 LOGIN_MAIL_ENABLED 作为 Worker 密钥设为 true。先用受控测试邮箱检查实际送达、禁用账号、UID 一致性、已开启多因素认证的账号、设备授权和重放拒绝。关闭该开关可撤下验证码入口并保持 Google 和密码登录。不能以旧版数据库的地址认领账号。
- 邮件码 5 分钟有效，绑定请求和设备，每次最多 5 次尝试。每个地址每分钟最多 1 封，每小时 5 封，同一来源 10 分钟 12 封，全站每个 24 小时窗口 90 封。限制是开发期配置。D1 只保存地址摘要、请求标识、带密钥的校验值、过期时间和尝试次数。过期行由定时清理处理。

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

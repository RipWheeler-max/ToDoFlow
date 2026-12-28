# ToDoFlow 维护交接

## 2026 年 12 月 25 日 · Android 0.4.3 本地候选版

0.4.2 的首次合并直接拼接两台设备的排序编号，可能出现多个第 0 项。两台设备各编辑不同事项时，自动重新编号也会被判为手动排序。已用旧 APK 内嵌页面复现。新版 firstSync.ts 对合并结果按云端在先、本机新增在后连续编号。merge.ts 在共同版本有重复编号时，先按各自稳定显示顺序比较，再沿用原有冲突检查。没有批量改写已保存的清单。

共享客户端源码已修改。仅 Android 生成了新包，已部署的网页与已安装的桌面端仍用旧逻辑。测试使用内存 SQLite 和模拟身份，不涉及线上账号。见[候选包验收记录](../release/README.md)。官网仍为第 7 版，发布前需在真机测试应用链接返回、覆盖升级和真实联网补传。

## 2026 年 12 月 24 日 · Android 0.4.2 官网测试版

官网第 7 版已发布 0.4.2，更新下载站前先同步源码提交 `b3918e1`。保留旧版下载链接。生产库迁移 0005_android.sql 已完成，无需再运行。原服务 d0be78c2 更新为 c65ba178。已核验正式包名和签名与 /.well-known/assetlinks.json 匹配。线上登录脚本与源码一致，新版登录页无人工核对码，旧配对页保留核对码。未用真实账号尝试同步。0.4.1 及桌面使用原设备配对接口。回退时先恢复旧版安装入口，避免已装 0.4.2 的客户端失去登录能力。新增字段允许为空，不必删除已有数据。

安卓 App 内的随机值和浏览器返回的一次性票据必须同时有效。处理应用链接时只接受对应 HTTPS 主机和 /android/return 路径，冷启动必须重新开始。未领取的头像地址、昵称和掩码邮箱三分钟后无法领取，按日清理。成功领取时删除临时记录。头像由原生层限域限量下载，失败不阻塞同步。禁止记录认证数据与个人资料。

## 2026 年 12 月 24 日 · Android 0.4.1

安卓版本来自 android/version.json，须与 AndroidManifest.xml 中的 versionName、versionCode 一致。桌面仍读取 client/package.json。先在 client 运行 npm run portable，再从工程根目录运行 android/build.sh，使用原签名。检查 APK 内 assets/index.html 与本轮 client/dist/ToDoFlow-Next.html 完全相同。详见[安卓构建记录](../release/README.md)。官网第 6 版已提供安卓测试包，桌面包、默认更新清单和云端未变。后续切换下载站前先对齐官网源码提交 3c9e89a，保留 0.4.1 测试包及历史下载链接。

## 0.4.0 云服务与桌面预览

截至 2026 年 12 月 23 日，官网安装包和旧服务为 0.3.3，[0.4.0 云服务](https://todoflow-cloud.roguesky029.workers.dev/)已独立部署并进入验收，当前开发分支为 feat/owner-insights-sync。Android、Windows 和 macOS 已用新地址构建并逐包核验。iOS 暂停。旧 Swift 项目在仓库外，保持独立。

## 接手时先看

| 关注点 | 文件 | 需要维持的行为 |
| --- | --- | --- |
| 清单规则 | client/src/model.ts、client/src/compat/workspace.ts | 最多十层、5000 项、同步请求 1 MiB，删除保留记录，图片只在本机 |
| Android | client/src/AndroidHome.tsx、android/src | 触摸界面、系统浏览器授权、本机 IndexedDB |
| 桌面 | client/src-tauri/src、client/src/main.tsx | SQLite 存储、分栏与独立小窗、本机助手 |
| 同步 | client/src 下的 io.ts、workspace.ts、firstSync.ts、pending.ts、merge.ts | 本机独立、账号隔离、临时断网补传、冲突核对 |
| 后端 | cloud/worker.mjs、cloud/identity.mjs、cloud/drizzle、sync/worker/index.js | 验证身份、一次性设备授权、按版本提交和清空 |
| 运营 | cloud/insights.mjs、ops/、release/web/demo.js | 最少采集、所有者权限、区分下载与安装 |
| 发布 | cloud/target.mjs、release/、CHANGELOG.md | 核对服务地址，文档和安装包对应同一版本 |

## 同步出现问题时

1. 先确认使用本机清单、旧版云清单还是新账号空间。不要收集密码、密钥或私人备份。先在客户端导出草稿和当前清单。
2. 401 或 403 检查会话、账号、设备撤销和授权域名。409 先拉取最新版本，只合并独立修改。涉及同一条记录、排序或上下级变化时，保留草稿供核对。不能将旧草稿自动写回已清空的空间。
3. 413 或 422 检查大小、非法字段、父子关系和删除记录。网络异常、限流或临时服务故障时，应用保存草稿并在前台重试，最长间隔约两分钟。完全退出后停止上传，重新登录同一账号可恢复。
4. 普通修改可发送 changes，服务端验证完整树再执行一次条件写入。兼容完整 items 请求。响应丢失后原样重试沿用原操作编号，内容变更则换新编号。服务端仍保存整份清单，增量优化主要减少上行流量。

## 每次更新

- 同步更新[使用指南](guide.md)、[更新记录](../CHANGELOG.md)、应用内记录和官网说明。涉及账号、统计或部署时同步更新[后端](../cloud/README.md)和[后台](../ops/README.md)，复核隐私说明。
- 执行 `node release/check-docs.mjs`，再运行[回归测试](../cloud/README.md)。区分通过、失败、受环境限制及未实机验证。测试数据只写入临时目录或内存库。
- 依照[发布步骤](../release/README.md)校验签名、版本、归档内容、下载和升级提醒。未完成云端验证前，保留原官网和已发布的标签。发布成功需要线上回读验证。

## 2026 年 12 月 23 日验收

- 已在 Cloudflare 确认 12 月 21 日 19:00（北京时间）部署的邮件修复版接收全部流量。所有者使用真实邮件完成首次登录。只读查询确认，申请前、申请后、验证后的管理员数依次为 0、0、1，有效待验证链接数依次为 0、1、0。无需重新绑定。邮件可能被 Gmail 归入垃圾邮件。
- 线上共 11 张业务表、5 条迁移记录。排障时只查记录数量，不输出 UID、摘要、邮箱或登录链接。不要清空 report_owner，不要新建同名服务或重放旧迁移。
- 管理员验证和普通清单登录分开记录。进入报表不会自动创建清单或计入云同步活跃账号。控制台用量含验收请求，不能用来推算用户数量。

## 当前待办

Cloudflare 邮箱已验证，使用 Workers Free 与 Firebase Spark。Worker 和 D1 均名为 todoflow-cloud，DB 已绑定。登录域名已获授权。[后台邮件入口](https://todoflow-cloud.roguesky029.workers.dev/?admin)已启用。仍需核对后台只读用量、普通用户之间的隔离、Google 与邮箱登录、注册验证与密码重置、设备互相修改、离线补传、撤销与升级。完成验收后再切换官网。

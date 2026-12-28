# ToDoFlow 维护交接 · 0.4.0

截至 2026 年 12 月 21 日，官网安装包和旧服务为 0.3.3，[0.4.0 云服务](https://todoflow-cloud.roguesky029.workers.dev/)已独立部署并进入验收，当前开发分支为 feat/owner-insights-sync。Android、Windows 和 macOS 已用新地址构建并逐包核验。iOS 暂停。旧 Swift 项目在仓库外，保持独立。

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

## 当前待办

Cloudflare 邮箱已验证，使用 Workers Free 与 Firebase Spark。Worker 和 D1 均名为 todoflow-cloud，DB 已绑定。迁移 0000 至 0004 已登记并核对。最后一项含所有者绑定和一次性登录请求。首次登录后核对 report_owner 恰有一行，无需读取摘要。切勿清空该表来处理登录失败。不要新建同名服务或重放旧迁移。登录域名已获授权。[后台邮件入口](https://todoflow-cloud.roguesky029.workers.dev/?admin)已上线，等待所有者亲自验证。检查所有者 UID、只读用量权限、跨账号隔离、真实 Google 与邮箱登录、验证邮件和密码重置、设备互相修改、离线补传、撤销与升级。完成验收后再切换官网。

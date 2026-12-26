# ToDoFlow 维护交接 · 0.4.4 开发版

## 后续开发与发布

- 日常开发先同步 GitHub。开始前核对分支和未提交改动，换电脑前检查待提交内容、提交并推送当前开发分支，确认远程版本。在另一台电脑接着做同一项任务时，先切到对应分支并用 `git pull --ff-only` 更新。遇到分叉先保留双方的提交，不强推覆盖。公开仓库的开发分支同样公开，签名私钥、口令和生产凭据不入库。
- 按任务开分支，同一个 PR 可以持续更新。提交、推送和合并均不自动发布到官网。桌面打包工作流仅手动触发。
- 需要真机验证时出内部测试包。确定对外版本后，按[发布流程](../release/README.md)先打包、验收，再同步[官网](https://todoflow-next.teal-quail-5634.chatgpt.site/)。保留上个可用版本，回下载核验后通知用户。
- Windows、macOS、Android 的公开登录共用 DeviceLogin、系统浏览器登录页和 Firebase 身份服务。任一端新增或调整登录功能，都需同时核对另外两端。普通邮箱注册不按服务商限制。Google 首次登录自动建号，邮箱密码首次注册后验证邮箱。数字验证码是独立可选项，未接通发信服务时不显示。
- 用户已反馈 Google 登录成功。尚未确认使用的客户端版本，不能据此标记官网 Windows 0.3.3 或三端互通已验收。发布前在三端分别测普通邮箱、Google、登录取消、退出、清单同步与换号隔离。只以已验证的 Firebase UID 确定数据归属。

## 2026 年 12 月 26 日 · Windows 工作区

基线为 GitHub 的 preview/0.4.0 提交 2bd735caa64d7e591a53de404cdece38f9c47674。分支为 feature/unified-login-today。下列更新仅用于开发验证，不代表已经发布。保留原网站和所有安装包。

跨机比对时保留 `windows/0.4.4` 作为 Windows 快照。Mac 上先核对最新源码和本地改动，提交到独立的 Mac 分支。从 Mac 分支另建整合分支，在其中合入 Windows 改动，逐项处理冲突并测试。两个原始分支均保留，整合通过后再向 `main` 提 PR。不要重复应用同一批补丁。

1. 先取回 Mac 上 0.4.3 的源码、Worker 最新代码和迁移记录。核对 Android 版本码、签名、免核对码登录协议、头像、管理员邮件链接和设备资料。将本分支变更合并到最新基线，不能直接发布本分支覆盖后续版本。若迁移序号重复，请重新编号新增 SQL。新旧用户不能仅根据邮箱匹配。
2. 按[云端说明](../cloud/README.md)在测试环境启用邮件验证码。以 Google 和邮箱两种方式确认同一 Firebase UID 重开同一份清单，验证陌生账号隔离、退出和设备撤销。只批准自己发起的设备登录。验证原有管理后台登录权限没有变化。
3. 在 Windows 和 Mac 的主窗口点「今天」。用十层子项、暂停、删除、逾期、仅日期、跨午夜和重启测试筛选、勾选、修改、定位。两个窗口快速互切并分别修改同一任务，注意主窗口隐藏与最小化恢复、撤销、更新通知及草稿冲突。后台读盘已移至阻塞线程池，实际流畅度需要录制真机性能数据。
4. 依次运行 node release/check-docs.mjs、node cloud/target.mjs --release、客户端 npm test、npm run build、node cloud/prepare.mjs、node --test cloud/*.test.mjs ops/*.test.mjs 和 Rust 测试，再运行原生构建。禁止将临时测试资源当作部署包。Android 必须使用原密钥，核验可覆盖升级后再更新分发。

### 本地验证结果

- 官网发布脚本增加平台与版本对应检查、安装包校验和防止覆盖历史文件的检查。`python3 -B release/test_verify.py -b` 的 8 项离线回归通过。上次已确认的官网发布为 12 月 24 日，Android 0.4.2，用户看到 Windows 0.3.3。Android 0.4.3 为独立测试包。12 月 26 日本机无法解析官网源码仓库域名，尚未上架 0.4.4。下次须重新核对官网，不能将以上版本当作实时数据。
- Node 24.19.0 下 67 项客户端测试和 41 项云服务、登录页及运营测试通过，含两个本地 TLS 套件。版本、文档链接、四处云服务地址一致。桌面「今天」使用 React 服务端渲染检查了分组、任务路径、操作按钮及空状态。
- 网络无法下载 npm 依赖。临时环境使用本机 TypeScript、React 和 Tauri 2.11.5 的 core、event 源文件。图标、JSX 部分类型用临时声明。Worker 测试使用本地静态资源和模拟账号、模拟邮件、内存数据库。这些结果不代表实际 Vite 构建、原生编译或线上验收。
- 仍需源代码合并、原生包构建、真实 Google 和邮件登录、三端同步及 Windows 窗口性能验收。未修改线上服务、数据库或发布渠道。

## 0.4.0 基线记录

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

Cloudflare 邮箱已验证，使用 Workers Free 与 Firebase Spark。Worker 和 D1 均名为 todoflow-cloud，DB 已绑定。迁移 0000 至 0003 已登记。不要新建同名服务或重放旧迁移。登录域名已获授权。检查所有者 UID、只读用量权限、跨账号隔离、真实 Google 与邮箱登录、验证邮件和密码重置、设备互相修改、离线补传、撤销与升级。完成验收后再切换官网。

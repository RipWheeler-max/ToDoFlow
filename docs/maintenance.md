# ToDoFlow 维护交接 · 桌面 0.4.10 / Android 0.4.14

> **版本递增与安装包清理规则（自 2026-12-29 起生效）**：
> 1. **按改动端独立升版本号**：动了哪一端就递增哪一端的版本号（Android 同步改 `android/version.json` 与 `android/AndroidManifest.xml`；桌面改 `client/package.json`、`tauri.conf.json`、`Cargo.toml`、`Cargo.lock`）。`updates.ts` 已支持直接从 GitHub Release 附件文件名识别各端独立版本号。
> 2. **每次有新版本直接删除旧版本安装包**：删除所有旧 GitHub Releases、旧 Release 附件与旧 Actions Artifacts，只保留当前最新构建，不再保留或混挂旧包（Git 提交与标签仍保留用于追溯代码）。

## 2026 年 12 月 30 日 · 桌面 0.4.10 / Android 0.4.14 本地优先秒开与离线可用

- `client/src/io.ts` + `client/src/workspace.ts`：新增 `cachedScope` / `readCache` / `writeCache` / `forgetCloudCache` 与基于 token SHA-256 的 `cloud-space-bind` 空间绑定（不落明文密钥）；启动优先读取本机缓存（Android IndexedDB / 桌面 SQLite / 网页 localStorage）立即渲染（`setReady(true)`）并在后台静默 `tick()` 增量同步；退出/401 自动清除缓存；`write()` 成功时先 `remember(null)` 再 `accept()` 确保服务端确认快照及时落盘。

## 2026 年 12 月 30 日 · 桌面 0.4.9 / Android 0.4.13 隐藏状态条与拖动落位零刷新

- `client/src/AndroidHome.tsx` + `client/src/main.tsx`：隐藏项目进度条时一并隐藏整条 `.ah-tools` / `.progress` 状态栏（不再残留「进行中」），并在 Android 项目 `···` 菜单补充「标记完成 / 重新打开」入口。
- `client/src/android.css` + `client/src/drag.ts`：移除 `.ah-row` 上会在 `.no-anim` 切换及 DOM 重排后重启整表淡入/上滑的 `ah-row-in` 级联动画；拖动落位在 `.no-anim` 开启时先提交乐观排序，等待一帧 React 提交重排后再清除浮层与邻居位移，彻底消除松手刷新与闪跳。

## 2026 年 12 月 30 日 · 桌面 0.4.8 / Android 0.4.12 每个项目独立控制进度条、备注角标放大与详情遮挡修复

- `client/src/appearance.ts` + `client/src/workspace.ts`：`Settings` 新增 `hideProgress: Record<string, boolean>`（默认值 `{}`），并在 `withAppearance`/`decodeAppearance` 映射为 `nextHideProgress` 备份数组，不改动 `SyncItem` 同步协议以免影响旧版本客户端。
- `client/src/components.tsx` + `client/src/main.tsx` + `client/src/AndroidHome.tsx`：项目 `···` 菜单与顶层项目 `Editor` 增加「显示进度条」开关（`role="switch"`）；隐藏后 Android 隐藏卡片与详情页进度条（保留勾选与状态文字），桌面/网页隐藏卡片完成计数与详情栏进度环/计数（保留右侧状态）。
- `client/src/AndroidHome.tsx` + `client/src/components.tsx` + `client/src/style.css` + `client/src/android.css` + `client/src/phone.ts`：项目行与子项移除内联 `.ah-note`，统一为可点击 `.ah-note-badge`（项目详情头部为 `.ah-note-pill`）；`Editor` 新增 `noteExpanded` 全高放大/返回详情切换（Android 点角标默认放大且不强制弹键盘）；修复 `.editorBody > *` 与 `.dp-wrap` 缺乏 `flex-shrink: 0` 导致「选择日期 / 添加时间」被底栏压缩遮挡，修正 `phone.ts` 滚动容器指向 `.editorBody`，展开月历时自动滚入可视区。

## 2026 年 12 月 30 日 · Android 0.4.11 新建/保存确定动画丝滑化

- `client/src/workspace.ts`：`create` 与 `edit` 同样改为 0ms 乐观渲染（与 `reorder` 一致，硬失败回滚）。
- `client/src/main.tsx` + `client/src/android.css`：为 `.ah-compose` 增加 `dismissCompose` 175ms GPU 滑出淡出，确定时立即失焦并关闭面板不再等待网络；移除 `.ah-compose` 与 `.editorDialog` 的实时 `backdrop-filter` 避免键盘收起掉帧；新条目 `flash` 强制 `animation-delay: 0ms` 并延后 210ms 平滑滚动。

## 2026 年 12 月 29 日 · 桌面 0.4.7 / Android 0.4.10 拖动性能、FAB、防遮挡弹窗与 Todo 配色

- `client/src/drag.ts` + `client/src/workspace.ts`：一次性缓存同组几何坐标，消除拖行期间 `getBoundingClientRect` / `getComputedStyle` 强制重排；`ghost` 去掉每帧模糊；`reorder` 乐观更新并在 2 帧 `.no-anim` 内原子切换，消除邻居让位卡顿和松手回跳。
- `client/src/AndroidHome.tsx` + `client/src/android.css`：新建 `＋` 移至右下角悬浮 FAB（`scroll` 预留 `92px`），移除顶栏排序与详情「折叠全部」；手机端 `Todo` 备注改为角标。
- `client/src/components.tsx` + `client/src/style.css`：`Editor` 改为固定实底顶/底栏 + 独立滚动 `editorBody`（修复备注输入遮挡）；`Todo` 隐藏图标选择并启用 `0=默认, 1..9=柔和卡片色`（零迁移）。

## 2026 年 12 月 29 日 · Android 0.4.9 自由悬浮拖动与丝滑弹簧动效

- `client/src/drag.ts`：重做为自由 2D 浮起拖动 + 水平速度 EMA 倾角自动回正 + 零虚线空洞无缝让位 + 220ms 弹簧落位；保留原卡清晰字体/间距零失真。
- `client/src/AndroidHome.tsx`：接入 1:1 跟手左右切 Tab 与边缘橡皮筋回弹，以及 `ah-seg` 滑动分段胶囊。
- `client/src/android.css`：启用单层高质感毛玻璃（卡片/底栏/抽屉），配合全套 `--spring` / `--smooth` GPU 动效、列表级联入场及柔和波浪浮动。仅递增 Android 至 `0.4.9`（`409`）。

## 2026 年 12 月 29 日 · Android 0.4.8 拖动排序、新建面板与整体 UI 精修

- 重做 `client/src/drag.ts` 安卓拖动视觉（微压反馈、水平阻尼、原位虚线占位槽、插入指示线、边缘自动滚动及 125ms 落位动画），保持桌面跨栏拖放不变。
- 重做 `client/src/main.tsx` + `client/src/android.css` 新建底部抽屉（`今天`/`明天` 快捷截止日透传至 `submitQuick` 与 `Editor`）。
- 仅改动 Android UI，因此仅递增 Android 至 `0.4.8`（`408`），桌面端保持 `0.4.6`。

## 2026 年 12 月 29 日 · 桌面 0.4.6 / Android 0.4.7 会话持久化与体验优化

- **四端持久化登录与 90 天滑动续期**：Android `MainActivity.java` 改用 Android Keystore AES-256-GCM 加密写入 `SharedPreferences`；桌面端 `lib.rs` 写入 SQLite `settings`（保留键 `session_pair`）；网页端改用 `localStorage` 并支持登录页自动跳转 `/app`；服务端 `devices.mjs` / `email.mjs` / `worker.mjs` 将有效期延长至 90 天并在超过 15 天时自动滑动续期。
- **Android 体验与跨端 Todo**：新增跨端 `Todo` 列表、Android 4 栏底栏左右滑动切换、个人资料独立页 + 相册直达 + 微信式裁剪器、长按拖动防滚动抢占、去除叠层 `backdrop-filter`、自定义月历与「今天」快捷按钮、移除「今天」红点。
- **按端独立更新检测**：`client/src/updates.ts` 改为按各端附件文件名解析版本号，避免同一 Release 中 Android `0.4.7` 与桌面 `0.4.6` 版本不一致时漏报或误报。

## 2026 年 12 月 28 日 · Android 0.4.6 应用内邮箱登录与各端独立版本

- **版本策略变更**：各端版本号独立递增。仅改动 Android 时只更新 `android/version.json` 与 `android/AndroidManifest.xml`（本次 `0.4.6` / `406`），不得连带升级 Windows / macOS（保持 `0.4.5`）。GitHub Releases 仅保留最新一页，同时挂出本次更新的 APK 与沿用未变的 `0.4.5` 桌面安装包（因 `updates.ts` 严格匹配标签版本号与文件名，桌面 `0.4.5` 不会被 `v0.4.6-preview.1` 误报更新）。
- **Android 登录变更**：移除 `NativeGoogleLogin.java`，在 `CloudTransport.java` / `MainActivity.java` / `DeviceLogin.tsx` 实现应用内邮箱登录（登录即注册：未注册自动 `signUp` + 发验证邮件，已注册直接登录，密码错误返回提示；验证后通过 `securetoken` 刷新令牌并调用既有 `/v1/auth/android-login` → `/v1/auth/android-redeem`）。待验证令牌仅保存在 `MainActivity` 内存（最长 5 分钟）。

## 2026 年 12 月 28 日 · Android 分组切换与原生 Google 登录接入（0.4.5 / 405）

- 修复 `AndroidHome.tsx` 切换状态分组时整页 `.ah-scene` 一起动画的问题：页面动画改为仅响应底部导航与项目进出（`sceneKey`），分组切换仅动画 `.ah-scroll` 内的 `.ah-list-pane`。
- 新增 `android/src/NativeGoogleLogin.java`（Android 14+ 平台 `CredentialManager` 直连 Google ID Token 线协议，常量核对自 `googleid-1.1.1.aar`）和 `CloudTransport` 的 `accounts:signInWithIdp` → `/v1/auth/android-login` 兑换接口。**启用条件**：在 Firebase 项目 `todoflow-95f29` 登记包名 `local.todoflow.next` 与签名 SHA-1（`EB:F8:FF:36:A0:CD:B2:DE:2F:B4:05:44:92:3B:40:70:A0:43:C6:88`），并将 Web OAuth Client ID 填入 `CloudTransport.GOOGLE_WEB_CLIENT_ID`（或通过 `/v1/config` 返回 `googleWebClientId`）。未配置前自动回退系统浏览器登录。
- 按用户规定：每次需求完成后提交并推送到 GitHub（备注更新内容），并重新构建替换 GitHub Releases 安装包（仅保留最新版 `v0.4.5-preview.1`）。

## 2026 年 12 月 28 日 · 跨平台整合

保留原有数据库迁移 0004_owner.sql 和 0005_android.sql，新增邮件验证码表改为 0006_mail_codes.sql。生产环境未变，验证码默认关闭。桌面授权继续使用设备挑战，安卓使用应用链接和一次性票据，管理员使用独立的邮件验证流程。

本轮在 [PR #2](https://github.com/RipWheeler-max/ToDoFlow/pull/2) 整合 Mac 分支 mac/0.4.3（30b0ca4）和 Windows 分支 windows/0.4.4（cc7c929）。保留 0.4.3 首次合并修复、离线回归测试和 0.4.2 发布记录。各端开发版本为 0.4.4，Android 版本码 404。以下为各阶段的历史记录。发布前仍需真机验证登录、离线补传、升级和窗口切换。

## 后续开发与发布

- 日常开发先同步 GitHub。开始前核对分支和未提交改动，换电脑前检查待提交内容、提交并推送当前开发分支，确认远程版本。在另一台电脑接着做同一项任务时，先切到对应分支并用 `git pull --ff-only` 更新。遇到分叉先保留双方的提交，不强推覆盖。公开仓库的开发分支同样公开，签名私钥、口令和生产凭据不入库。
- 按任务开分支，同一个 PR 可以持续更新。提交、推送和合并均不自动发布到官网。开发阶段 **GitHub Releases 只保留最新一版**：2026 年 12 月 28 日已从 `29c7867` 本机构建三端 `0.4.4`（Android 版本码 `404`），发布到 [v0.4.4-preview.1](https://github.com/RipWheeler-max/ToDoFlow/releases/tag/v0.4.4-preview.1) 并删除旧的 `v0.3.0-preview.1` 至 `v0.3.3-preview.1` Releases（Git 标签保留）。桌面打包工作流仍为手动触发，勾选 `publish_release` 可自动替换旧 Release（Android APK 仍需原签名私钥在本地构建）。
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

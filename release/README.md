# ToDoFlow 下载与版本管理

> **版本递增与安装包清理规则（自 2026-12-29 起生效）**：
> 1. **动哪端升哪端**：每次发版按实际改动递增对应平台版本号（Android 同步改 `android/version.json` 与 `android/AndroidManifest.xml`；桌面改 `client/package.json`、`tauri.conf.json`、`Cargo.toml`、`Cargo.lock`）。
> 2. **直接删除旧版本安装包**：每次发布新版本或新测试包时，删除所有旧 GitHub Releases、同标签下未覆盖的旧附件以及过期/被替代的 GitHub Actions Artifacts，**不再保留或混挂旧版安装包**（代码历史由 Git 提交与标签保留）。

## 桌面 0.4.10 / Android 0.4.14 · 2026 年 12 月 30 日

- **本地优先秒开与离线可用**：四端按账号空间缓存最新已确认快照与 token 摘要绑定，启动直读本机缓存立即呈现（无网可用），联网后后台静默增量同步。

## 桌面 0.4.9 / Android 0.4.13 · 2026 年 12 月 30 日

- **隐藏进度条彻底精简 & 拖动落位零刷新**：关闭项目进度条时一并隐藏「进行中」状态栏（Android 菜单内可标记完成/重新打开）；移除列表行级联淡入重播并帧同步落位清理，彻底消除拖动排序最后的刷新感。

## 桌面 0.4.8 / Android 0.4.12 · 2026 年 12 月 30 日

- **每个项目独立控制显示进度条**：项目 `···` 菜单与「编辑详情」新增「显示进度条」开关（本机偏好保存并随 JSON 备份保留，兼容旧版客户端）。
- **备注角标化、放大编辑与详情弹窗防遮挡**：Android 项目列表/子项/详情统一收起备注为可点击角标/按钮；`Editor` 新增「放大 / 返回详情」全高备注模式；修复「选择日期 / 添加时间」被底部栏压缩遮挡并优化月历自动滚入。

## 桌面 0.4.7 / Android 0.4.11 · 2026 年 12 月 30 日

- **Android `0.4.11`（`411`）确定动画丝滑化**：新建/编辑确定改为 0ms 乐观渲染并立即播放顺滑收起动画，移除输入法收起期间的模糊重绘开销，新条目零延迟柔和浮入。桌面端保持 `0.4.7`。

## 桌面 0.4.7 / Android 0.4.10 · 2026 年 12 月 29 日

- **零卡顿物理拖动 + 右下角悬浮加号 + Todo 配色与防遮挡编辑**：缓存同组坐标消除重排、乐观提交排序消除落位回跳；`＋` 移至右下角拇指区并精简顶栏；`Editor` 改为分栏实底顶/底栏防遮挡；手机端 `Todo` 备注改为角标；`Todo` 取消图标改为 9 款柔和卡片色。

## 桌面 0.4.6 / Android 0.4.9 · 2026 年 12 月 29 日

- **Android `0.4.9`（`409`）丝滑升级**：自由悬浮拖动（零虚线空洞、速度倾角、弹簧让位与落位）、液态毛玻璃卡片与底栏、iOS 风格滑动分段胶囊、1:1 跟手左右切栏及级联入场动效。桌面端保持 `0.4.6`。

## 桌面 0.4.6 / Android 0.4.8 · 2026 年 12 月 29 日

- **Android `0.4.8`（`408`）UI 精修**：重做长按上下拖动排序 UI（微压反馈、虚线占位槽、插入指示线、边缘自动滚动与落位动画）、重做贴合键盘的新建底部面板（含 `今天`/`明天` 快捷标签）并全面提升卡片纯净度、阴影层次、逾期徽标与底栏过渡质感。桌面端保持 `0.4.6`。

## 桌面 0.4.6 / Android 0.4.7 · 2026 年 12 月 29 日

- **会话持久化 + 90 天滑动续期**：修复 Android（Keystore 加密 `SharedPreferences`）、桌面（SQLite `session_pair`）、网页（`localStorage` + 自动跳转 `/app`）退出重开掉线问题；服务端默认 90 天有效期并在活跃超过 15 天时自动滑动续期。
- **Todo 与 Android 体验优化**：新增跨端 `Todo` 列表、底栏 4 栏左右滑动切换、个人资料独立页与相册裁剪、长按拖动排序、流畅弹窗、自定义日历与移除「今天」红点。
- **独立版本号检测**：`updates.ts` 按平台附件名解析版本，正确区分 Android `0.4.7` 与桌面 `0.4.6`。

## 开发同步、内部测试与官网发布

- 改文案、调样式或做一项功能的中间步骤时，测试后提交到 GitHub 开发分支，不改官网版本号。
- 登录、升级、跨端同步、窗口切换等需要真机验证时，按需生成内部包并记录对应提交。测试包不替换官网正式下载。
- 本轮目标完整可用后选定候选提交。建议验收同一账号在安卓与 Windows 互相同步、取消登录、断网恢复、升级保留数据和桌面「今天」。有阻断使用的问题先处理。线上严重故障可单独发布修复版，无需等待整批功能完成。

### 确定对外发布版本后

1. 在原项目合并最新客户端和线上服务的改动。确认登录和同步兼容，更新版本、文档和网页模板。核对安卓签名证书与上个已发布 APK 相同、版本码递增，检查 Windows x64 便携包与 Mac arm64 包。
2. 打开现有公开站点的最新源码并保留历史下载。若站点工作目录位于其他位置，将环境变量 `TODOFLOW_SITE_DIR` 设为实际站点根目录。执行 `python3 release/pack.py`，这一步生成下载页、发布清单并校验实际包。缺少新包时保持原有下载，不得只改版本号或重命名旧包。
3. 预览并发布到原官网，保持公开访问。发布后从项目根目录执行 `python3 release/verify.py`，匿名获取首页、清单和各安装包，确认平台、显示版本、文件名、长度、SHA-256 均匹配。核验失败要明确记录，不能通知用户按新版测试。保留上一个完整站点版本以便恢复。
4. 记录实际发布所用的 Git 提交、版本标签和校验结果，把真实下载地址和测试要点发给用户。

## 0.4.6 · 2026 年 12 月 28 日 · 仅更新 Android（桌面保持 0.4.5）

遵循各端独立版本规则：本次仅迭代并重新构建 **Android `0.4.6`（版本码 `406`）**，Windows x64 与 macOS arm64 保持 `0.4.5` 不变（沿用上一轮已校验的 `0.4.5` ZIP 包挂载到同一 Release 页，方便下载且不误触发桌面更新提醒）。

- 发布页：[v0.4.6-preview.1](https://github.com/RipWheeler-max/ToDoFlow/releases/tag/v0.4.6-preview.1)（删除旧 `v0.4.5-preview.1` Release）。
- 移除原生 Google Credential Manager，改为应用内邮箱登录（未注册自动注册并发送验证邮件，免跳转浏览器，支持重发验证与忘记密码）。
- [Android 0.4.6 校验清单](v0.4.6.json) · 桌面 `0.4.5` 校验值见 [v0.4.5.json](v0.4.5.json)。

## 0.4.5 · 2026 年 12 月 28 日 · GitHub Releases 唯一开发版

按开发阶段规则，本版构建后直接替换 GitHub Releases（仅保留 [v0.4.5-preview.1](https://github.com/RipWheeler-max/ToDoFlow/releases/tag/v0.4.5-preview.1)，删除 `v0.4.4-preview.1` Release）。

- 修复 Android 首页切换「进行中 / 已完成 / 已暂停」时整页动画闪烁的问题，改为仅动画下方列表容器。
- 新增 Android 14+ 原生 `CredentialManager` Google 登录链路（`NativeGoogleLogin.java` + `CloudTransport` 的 `accounts:signInWithIdp` → `/v1/auth/android-login` 兑换）；待 Firebase 项目 `todoflow-95f29` 登记 SHA-1 与 Web OAuth Client ID 后启用免跳转登录，当前默认回退系统浏览器登录。
- [校验清单](v0.4.5.json)记录本次三端安装包大小与 SHA-256。

## 0.4.4 · 2026 年 12 月 28 日 · GitHub Releases 唯一开发版

开发阶段调整为 **GitHub Releases 仅保留最新一版，有新版本直接替换并删除旧 Release**（保留 Git 提交标签以便追溯代码）。已从提交 `29c7867f5502c26ffc43148a1496ce1150f53811` 在本机构建三端安装包并发布至 [v0.4.4-preview.1](https://github.com/RipWheeler-max/ToDoFlow/releases/tag/v0.4.4-preview.1)，同时删除旧的 `v0.3.0-preview.1` 至 `v0.3.3-preview.1` Releases。

- [校验清单](v0.4.4.json)：客户端 70 项、云端与后台 57 项、Rust 3 项测试通过；`release/check-docs.mjs` 与 `cloud/target.mjs --release` 通过。
- 三端包扫描均不含旧服务地址 `todoflow-cloud.teal-quail`，均包含 `todoflow-cloud.roguesky029.workers.dev`。
- Android 版本码 `404`，沿用原签名（证书 SHA-256 `8857d4a3dfc810474755de8f77201fa44e960a2a8b9e2c5af0975fcac0d12338`），内嵌 `assets/index.html` 与 `client/dist/ToDoFlow-Next.html` 逐字节一致。
- macOS arm64 `Info.plist` 版本 `0.4.4`，本地 ad-hoc 签名打包前后校验通过；Windows x64 便携包包含 `ToDoFlow.exe`、`WebView2Loader.dll` 与最新 `agent/` 目录（未作 Windows 代码签名）。
- GitHub Actions 桌面工作流已增加可选参数 `publish_release`，勾选后可按 `updates.ts` 规范命名打包并替换旧 Release（Android APK 仍需在有原签名私钥的本机构建补传）。

## 0.4.3 · 2026 年 12 月 25 日 · Android 本地候选版

版本码 403，包名和签名与 0.4.2 一致。[本地候选包校验值](v0.4.3.json)仅对应本轮构建。APK 的 v2、v3 签名和 zipalign 验证通过，内嵌页面与本次构建相同。未修改官网、默认更新清单、GitHub Release 或生产服务。

0.4.2 复测中，首次合并后立即断网勾选、另一端独立改名时出现了误报。0.4.3 通过 10 项 APK 页面模拟测试，包括原失败场景、重复编号旧数据、有效冲突、退出、换号与设备撤销。客户端 66 项、云端和后台 38 项、Rust 3 项、Java 传输与头像套件均通过。另用 1 至 10 项的手机和电脑清单组合验证两种编号格式，共 200 组。

### 复测 Android 候选包

先按下文步骤在本机构建 APK，并运行 `node cloud/prepare.mjs`。使用 Node.js 22.23 及以上版本并确保可运行 unzip。在仓库根目录运行下列命令。

```sh
npm install --prefix android/test --ignore-scripts
npm test --prefix android/test
```

测试从本项目构建的 APK 提取页面，使用模拟 Android 接口、内存存储和模拟身份访问本地 Worker。只运行可信的本地构建。真机的系统浏览器、账号验证、输入法、应用升级与真实多设备操作仍须单独验收。

## 0.4.2 · 2026 年 12 月 24 日 · Android 官网测试版

构建版本码 402，沿用 0.4.1 的包名和签名。已通过 64 项客户端测试、38 项云端和后台测试以及 Java 传输与头像测试，构建包内嵌页面一致。用模拟账号验证了免核对码登录、换号、退出、头像回退和重新登录。尚未用真实安卓设备测试 Google 授权和浏览器返回应用。

官网第 7 版已从提交 `b3918e10cd9e5b35d28cc3b3789c96f5a10f7080` 远程构建发布，应用提交 `c0d5cab`。线上重新下载 [ToDoFlow-Android-0.4.2.apk](https://todoflow-next.teal-quail-5634.chatgpt.site/files/ToDoFlow-Android-0.4.2.apk) 收到 HTTP 200，307770 字节，与本机签名包逐字节一致。[校验值](v0.4.2.json) 与线上 android-preview.json 一致，已核对 APK v2 和 v3 签名、版本码及 zipalign。正式更新清单仍指向 0.3.3。

[公开下载页](https://todoflow-next.teal-quail-5634.chatgpt.site/) · [在线发布清单](https://todoflow-next.teal-quail-5634.chatgpt.site/release.json) · [问题跟踪](https://github.com/RipWheeler-max/ToDoFlow/issues)

## 0.4.1 · 2026 年 12 月 24 日 · Android 官网测试包

[官网安卓下载区](https://todoflow-next.teal-quail-5634.chatgpt.site/#android)已于 12 月 24 日开放手动下载。官网版本 6，源码提交 `3c9e89a08c6cf9f3321255233960481ba5c5a6cc`，应用提交 `ecd81ff`。匿名下载获得 HTTP 200，APK 长度 307770 字节，逐字节核对、签名和对齐校验通过。android-preview.json 对应安卓测试包，release.json 继续指向 0.3.3，未触发全量更新。

[本次 APK 校验值](v0.4.1.json)仅对应安卓包。包名 local.todoflow.next，版本码 401，签名证书 SHA-256 为 `8857d4a3dfc810474755de8f77201fa44e960a2a8b9e2c5af0975fcac0d12338`，与 0.3.3 和 0.4.0 一致。

- 从 client 运行 npm run portable 后使用 JDK 17、Android SDK 35 和原签名运行 android/build.sh。通过 APK v2、v3 签名与 zipalign 校验，内嵌页面与本次构建一致。APK 保存在工程外的 outputs。release/pack.py 用于三端统一版本的发布，不用于单端预览。
- 64 项客户端测试和 Java 传输测试通过。用 APK 内嵌页面及模拟 Android 接口验证了窄屏输入、项目与子项、三级清单导入、深色模式、背景重载及模拟账号合并。预览框架出现过一条 MutationObserver 报错，单独打开应用页面未复现。
- 待真机检查覆盖升级、旧数据保留、系统相册、实际输入法、系统返回键、真实 Google 或邮箱登录和跨设备同步。未发布 GitHub Release。

## 0.4.0 · 云服务已部署，安装包验收中

先核对[维护说明](../docs/maintenance.md)与[独立后端迁移](../cloud/README.md)。[三端候选包校验值](v0.4.0.json)用于核对本轮构建。0.3.3 仍是公开版本。正式发布前执行以下检查。

1. 通过新版服务的登录、邮箱验证、找回、设备核对、后台权限和匿名访问检查。验证所有者、另一个测试账号和无登录访客。
2. 设置已验证的服务地址，执行 `node cloud/target.mjs --release` 和 `node cloud/standalone.mjs --probe`。切换地址后重新构建全部客户端。不得继续使用旧二进制。
3. 对照 Android 签名证书和版本码，再测试覆盖升级、断网编辑和跨端恢复。核对 Windows、macOS 安装包架构和资源。完成回归、文档与发布清单后再更新下载站。
4. 发布失败可先恢复上一份下载站和清单。原有下载链接、旧 Git 标签与旧账号数据库保持不变。已写入新库的数据应单独备份，不能让新账号写回旧的未验证邮箱空间。

### 复核 · 2026 年 12 月 23 日

- 生产环境已通过所有者邮件收取、首次绑定和一次性链接消费核验。已从 Cloudflare 控制台核对当日账号用量。此项与后台自动读取用量分开验收。
- 重新构建云端，验证构建后的匿名访问限制。云端及后台 31 项通过，含 4 项只读分析测试，外部分析接口用本地模拟响应。客户端 49 项、Rust 存储 1 项和 Android Java 传输 1 项通过，共 82 项。另有 14 项客户端测试和 2 项 Rust 测试因监听本机端口返回 EPERM 未通过，仍需复测。
- 三端候选包的文件长度和 SHA-256 与 [0.4.0 清单](v0.4.0.json)一致。普通账号登录和跨设备验收未完成，公开版保持 0.3.3。

### 本轮验证 · 2026 年 12 月 21 日

- 本地 78 项通过，含客户端 49 项、云服务与后台 27 项、Rust 数据存储 1 项及 Android Java 传输套件 1 项。其余 14 项客户端与 2 项 Rust 测试在启动本机服务时遇到监听权限限制（EPERM），仍需复测。模拟 Firebase 和安卓桥接仅用于本地验证。
- Android APK 校验通过，签名证书与 0.3.3 相同。macOS arm64 和 Windows x64 编译通过。打包时直接使用本次生成的 agent 目录，校验桌面应用内每项资源与源文件相同。已扫描三端成品，确认不含旧服务地址。已核对线上登录页、项目配置和跨站请求拦截结果。未完成 Google 登录、邮箱收发、用量查询或实体设备间同步的生产验证。

## 0.3.3 · 2026 年 12 月 20 日

- Android 首页顶部可以直接新建项目。底部切换「项目」「今天」「搜索」「设置」。
- 打开一个项目，就能在同一页展开和收起多级子项。可单独查看分支，也可搜索标题或备注，跳到对应子项。保留十层结构与同级排序。
- 「今天」列出逾期和今天到期的事项，跳过已完成、已删除和暂停项目下的事项。修复了只选日期后直接保存可能丢失日期的问题。
- 邮箱登录、AI 清单导入、同步备份和版本更新都移到 Android 设置。云清单支持 6 至 128 位独立密码，原密码继续有效。使用短于 12 位的密码时，请将 Windows 和 Mac 也升级到 0.3.3。
- 本机已检查窄屏操作、缩小可用高度时的编辑、十层定位、拖动排序、深色模式和隔离测试账号的双向同步。Android 与 Windows 仍待真机测试。

[下载页面](https://todoflow-next.teal-quail-5634.chatgpt.site/) · [校验清单](v0.3.3.json) · [使用指南](../docs/guide.md)

## 0.3.2 · 2026 年 12 月 20 日

- 重做 Android 单栏交互。系统栏与输入法占用的空间由原生容器处理。新建、编辑和菜单改用底部面板，放大勾选、菜单和导航按钮。点击标题进入子项，点「排序」后单独拖动手柄。
- 修正旧版 WebView 缺少随机标识 API 时无法新建的问题。系统返回键按层级关闭面板、退出排序、返回上一级。
- Windows、Mac、Android 和网页支持邮箱地址与 ToDoFlow 独立密码，保留旧版清单入口。暂不验证邮箱归属或发送找回邮件。
- 应用启动与前台使用期间检查官网和 GitHub，发现平台对应的新版本时提示下载，可稍后提醒或跳过此版。旧版需手动更新一次。
- Android 已完成窄屏页面交互、模拟键盘高度、登录同步、通信与 APK 签名检查，尚待真机验收。Windows 未在真机验收。

[下载页面](https://todoflow-next.teal-quail-5634.chatgpt.site/) · [校验清单](v0.3.2.json) · [使用指南](../docs/guide.md)

更新检查读取官网 release.json 和 GitHub Releases 的已发布附件。每次发布需递增三段版本号，标签可使用 v0.3.2-preview.1 的形式。只增加同版本的预览后缀不会触发新提示。单独修改网页介绍或提交 Git 代码也不会提示。下载后可核对 SHA-256。

## 0.3.1 云清单体验版 · 2026 年 12 月 20 日

[下载页面](https://todoflow-next.teal-quail-5634.chatgpt.site/) · [校验清单](v0.3.1.json) · [登录与授权指南](../docs/guide.md)

Windows 10/11 x64、Apple 芯片 Mac、Android 8+ 共用网页登录和设备密钥协议。Windows 包未做代码签名，Mac 使用本地签名，尚未公证。Android 沿用原签名，新增联网权限用于云同步。更新前先导出备份，iOS 暂不提供安装包。

应用测试 44 项、Rust 测试 3 项、公众云端测试 9 项、私有模式测试 5 项通过。Java 传输测试覆盖请求方法、固定地址、授权格式、状态码和响应大小。本机使用临时账号和模拟 Android 接口验证手机界面与网页双向同步及撤销。Windows 与 Android 尚未真机验收，未使用正式账号完成端到端登录。

## 0.3.0 三端体验版 · 2026 年 12 月 20 日

| 平台 | 下载 | 字节数 |
| --- | --- | ---: |
| Windows x64 | [ToDoFlow-Windows-x64-0.3.0.zip](https://todoflow-next.teal-quail-5634.chatgpt.site/files/ToDoFlow-Windows-x64-0.3.0.zip) | 8869403 |
| macOS Apple 芯片 | [ToDoFlow-macOS-arm64-0.3.0.zip](https://todoflow-next.teal-quail-5634.chatgpt.site/files/ToDoFlow-macOS-arm64-0.3.0.zip) | 6233808 |
| Android 8+ 离线版 | [ToDoFlow-Android-0.3.0.apk](https://todoflow-next.teal-quail-5634.chatgpt.site/files/ToDoFlow-Android-0.3.0.apk) | 283194 |

[GitHub 预发布归档](https://github.com/RipWheeler-max/ToDoFlow/releases/tag/v0.3.0-preview.1) 已保存三端原始安装文件和校验清单。官网下载文件均已从公网匿名获取，逐一核对文件长度和 SHA-256。以下记录可独立于网站使用。

```text
83f34a0c06764fa93ce0f9fe45ec7b8e736c8a35e1ac4d85ff951be29532e60a  ToDoFlow-Windows-x64-0.3.0.zip
33e61b4cb84489649b3e99ccd2716740bbee167b31e7e07391a8d7c632a81781  ToDoFlow-macOS-arm64-0.3.0.zip
f433df2507290ad0bda9073474874547175d5c96a9627aba009d1236677ce57a  ToDoFlow-Android-0.3.0.apk
```

### 安装与验证

- Windows 使用 x64 便携包。将整个 ZIP 解压到可写目录，打开 ToDoFlow 文件夹里的 ToDoFlow.exe。保留 WebView2Loader.dll 和 agent 文件夹。需要 Microsoft Edge WebView2 运行时。离线清单无须 Node.js。EXE 没有 Windows 代码签名，已检查可执行文件架构和依赖，待真机运行。
- Mac 端支持 Apple 芯片。解压后为 ToDoFlow Next.app，与旧版 Swift 应用独立。已核对 arm64 和解压后的本地签名，未通过 Apple 公证。命令行测试在 macOS 注册图形应用时退出。解压后为独立测试副本设置不同的应用标识和数据目录，重新本地签名，经桌面启动验证主窗口、分栏和账号面板。未验证互联网下载后首次运行的系统限制。
- Android 使用系统 WebView 和离线数据。APK 通过 v2、v3 签名验证和 zipalign 校验，待真机测试。卸载前先从「更多操作 → 同步与备份」导出 JSON。
- iOS 暂不发布。下载页不提供公共账号服务。不同电脑上的本机账号独立。可通过云清单的设备密钥配对，或连接同一台自建 HTTPS 账号服务器。本机账号和本地 Agent 需要 Node.js 22.23 或更新版本。
- 已执行 40 项应用与同步测试和 3 项 Rust 测试，全部通过。

在 Windows PowerShell 中可核对下载包，输出应和上表的 Windows 校验值一致。

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath ./ToDoFlow-Windows-x64-0.3.0.zip
```

### 构建记录

- 账号同步开发基线为 [v0.3.0](https://github.com/RipWheeler-max/ToDoFlow/tree/v0.3.0)，提交 `fb37ae4982c01b6b45a792efbe210eba41f23729`。
- 官网独立 Git 仓库的发布提交为 `2d275a886cd20d8857bf7fb0fdf9721be90830ce`，对应官网第 1 版。该提交保存静态页、下载文件和校验清单。
- 本次客户端发布标签为 `v0.3.0-preview.1`，包含桌面改动、Android 工程、官网下载页源文件、校验清单及打包脚本。

## 构建体验包

1. 在 client 目录安装依赖，运行 npm test 和 npm run portable。进入 src-tauri，运行 cargo test --lib --locked。
2. Windows 使用 x86_64-pc-windows-gnu、LLVM-MinGW 和对应 Rust 标准库，编译 release 并启用 custom-protocol。保留同一份前端构建的 agent 目录及 WebView2Loader.dll。
3. Mac 生成 arm64 应用包，运行 release/mac.sh。第一个参数为 release 可执行文件绝对路径，第二个参数为相对仓库根目录的 app 模板路径。发布编译设置 Rust 的 --remap-path-prefix 及 C 的 -ffile-prefix-map，清除个人目录路径。
4. Android 使用 JDK 17 和 Android SDK 35。设置 JAVA_HOME、ANDROID_JAR、BUILD_TOOLS、TODOFLOW_SIGN_DIR 后运行 android/build.sh。已发布应用务必续用原签名，--init-key 仅用于全新应用。
5. 在独立 website 目录中准备好托管配置，执行 python3 release/pack.py，核对 website/dist 仅包含静态页面、清单和三端文件。发布后执行 python3 release/verify.py https://todoflow-next.teal-quail-5634.chatgpt.site/ 验证实际下载。

## 后续迭代

1. 在 GitHub Issues 记录平台、版本、复现步骤、预期和实际结果。截图先遮住真实清单、账号和密钥。
2. 修复时关联问题编号，保留复现测试。新版本更新应用版本、安卓 versionCode 和更新记录。安卓续签使用同一份本地密钥。签名文件、密码、个人数据和备份都放在 Git 与发布目录之外。
3. 先用新建的测试清单验证多层新增、勾选、拖动、重启保留、导出和恢复。桌面端另测同一服务器的登录、双向修改和冲突提示。
4. 记录完整源码提交、版本标签、产物哈希与官网版本。用匿名下载核对三端文件后再关闭对应问题。
5. 如需回退官网，重新发布上一次已验证的网站版本，并核对该版本的清单。回退客户端前先导出数据，先在独立目录验证恢复。不要覆盖旧版 Swift 数据或移动已发布标签。

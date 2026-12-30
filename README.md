<div align="center">
  <img src="client/public/icon-512.png" width="92" alt="ToDoFlow">
  <h1>ToDoFlow</h1>
  <p>把一个大项目，拆成今天能完成的下一步。</p>
  <p><a href="https://todoflow-next.teal-quail-5634.chatgpt.site/">官网与下载</a>　·　<a href="https://todoflow-cloud.teal-quail-5634.chatgpt.site/">登录云清单</a>　·　<a href="https://github.com/RipWheeler-max/ToDoFlow/releases">版本归档</a>　·　<a href="https://github.com/RipWheeler-max/ToDoFlow/issues">问题反馈</a></p>
</div>

ToDoFlow 是一款开源的多级待办应用。桌面版像文件夹一样逐栏展开项目，选中一个任务，下一栏就会显示它的子项。往下拆得再细，也能看见它属于哪个项目。Android 上打开项目就能在同一页展开多级子项，也可以只看一条分支。

比如筹备一次旅行。第一栏选「夏日旅行」，第二栏打开「行前准备」，第三栏勾掉「购买旅行保险」。把行前清单单独固定在桌面，订酒店时就能随手核对。想先试试手感，可以直接操作[官网上的示例清单](https://todoflow-next.teal-quail-5634.chatgpt.site/)，刷新即可重置。

## 当前开发版本（各端独立递增）

已发布至 [GitHub Releases](https://github.com/RipWheeler-max/ToDoFlow/releases)，开发阶段每次更新都会直接替换 GitHub Releases，仅保留最新一版（哪一端有改动就递增哪一端的版本号）：
- **Android `0.4.12`（版本码 `412`）**：每个项目支持独立设置显示/隐藏进度条；项目与 Todo 备注统一收起为可点击角标并支持放大全高阅读/编辑；修复详情弹窗「选择日期 / 添加时间」被底部遮挡；同时包含新建/编辑确定 0ms 乐观渲染与顺滑收起动画、零重排乐观落位拖动排序、右下角悬浮 `＋` 按钮与 9 款柔和卡片配色。
- **Windows x64 / macOS arm64 `0.4.8`**：每个项目支持独立设置显示/隐藏进度条；新增备注放大全高编辑模式并修复详情弹窗底部遮挡；同时包含 Todo 9 款卡片配色与乐观排序拖动。

以[使用指南](docs/guide.md)和[维护交接](docs/maintenance.md)为准。下方为历史版本记录。

## 版本与进度

[Android **0.4.2** 测试版](https://todoflow-next.teal-quail-5634.chatgpt.site/#android)已开放下载。Android **0.4.3** 为本地候选版，修复首次合并后两端独立修改误报冲突的问题。桌面预览版仍为 0.4.0。安卓操作和升级前的备份步骤见[使用指南](docs/guide.md)。以下下载和操作说明对应 0.3.3。

默认更新版本为 **0.3.3**。本分支的 [**0.4.0 云清单**](https://todoflow-cloud.roguesky029.workers.dev/)已独立部署，安装包处于验收阶段。两个版本不共用账号空间，请先在旧版导出 JSON。原私人同步站已停用。登录、离线补传与迁移详见[新版使用指南](docs/guide.md)，开发者和接手项目的 AI 可从[维护说明](docs/maintenance.md)开始。

## 选一个入口

| 平台 | 如何使用 | 数据与同步 |
| --- | --- | --- |
| [浏览器](https://todoflow-cloud.teal-quail-5634.chatgpt.site/) | 登录后直接使用，适配电脑和手机 | 同一账号跨浏览器同步 |
| [Windows 10/11 x64](https://todoflow-next.teal-quail-5634.chatgpt.site/files/ToDoFlow-Windows-x64-0.3.3.zip) | 完整解压，双击 ToDoFlow.exe。保留 DLL 和 agent 目录，需要 WebView2 | 云清单、本机离线、自建账号服务 |
| [macOS · Apple 芯片](https://todoflow-next.teal-quail-5634.chatgpt.site/files/ToDoFlow-macOS-arm64-0.3.3.zip) | 解压并将 ToDoFlow Next 拖入应用程序 | 云清单、本机离线、自建账号服务 |
| [Android 8+](https://todoflow-next.teal-quail-5634.chatgpt.site/files/ToDoFlow-Android-0.3.3.apk) | 安装 APK，需要较新的系统 WebView | 云清单、本机离线、JSON 备份 |

官网下载无需登录。Windows 包尚未进行代码签名，Mac 包为本地签名，未经 Apple 公证。Windows 和 Android 仍待真机验收。iOS 暂无独立安装包。下载后可核对[文件校验值](release/v0.3.3.json)。

## 日常使用

- **安卓首页**　在「我的项目」右上角新建。底部的「今天」汇总到期和逾期任务，「搜索」直接定位到子项。「设置」中可以登录、导入 AI 清单或备份。
- **分层管理**　最多十层。项目与子项都可以完成，有未完成的子项时可以选择是否一并完成。
- **随手整理**　拖动排序、跨目录移动、记录备注、设置截止时间，或从已删除列表中恢复误删的分支。
- **桌面小窗**　只把正在做的分支固定在桌面。每个窗口可以单独调整透明度、背景和置顶状态。
- **接入本机助手**　用 AI 入口导入带缩进的清单，也可以主动开启 MCP 接口，授权可信的本机助手操作桌面本地清单。
- **保留自己的数据**　支持 JSON 备份与旧版 Mac 清单导入。旧版 Swift 应用独立保留。

## 连接云清单（公开版 0.3.3）

1. Android 打开「设置 → 邮箱登录 / 注册」，Windows 和 macOS 点「登录」，或打开[云清单](https://todoflow-cloud.teal-quail-5634.chatgpt.site/)。第一次用请选择「注册账号」，填写自己的邮箱并设置 6 至 128 位的 ToDoFlow 独立密码。建议使用更长且不重复的密码。请勿输入邮箱本身的密码。
2. QQ、163、Gmail 和企业邮箱等常见地址均可使用。体验版将邮箱地址用作登录名，暂未验证邮箱归属，也没有邮件找回功能。请保存好密码。若地址已被注册且并非本人操作，请勿在该账号保存数据。
3. 其他设备用同一邮箱和 ToDoFlow 密码登录。首次登录时本机清单仍留在本机。若云端为空，可在「同步与备份」里点「从本机清单开始同步」。退出后回到本机清单。应用完全退出后需要重新登录，单次授权最长 7 天。
4. 旧版 ChatGPT 登录用户可在网页版点「找回旧版清单」，登录原账号并导出 JSON，再用新账号恢复备份。恢复会替换目标清单，请先备份。新旧账号不会因邮箱相同自动合并。

0.3.1 及更早版本需手动更新一次。0.3.2 起，应用启动及使用期间约每 8 小时检查官网和 GitHub 的安装包。手动检查请打开 Android 的「设置 → 版本与更新」或桌面端的「窗口设置 → 检查更新」。提醒后由你决定是否下载。

桌面端「本机体验」的账号只保存在本机。公开云清单和自建账号服务分别存储数据。切换到不同账号或恢复备份前，先导出当前清单。详见[使用指南](docs/guide.md)和[隐私说明](https://todoflow-cloud.teal-quail-5634.chatgpt.site/privacy)。

## 参与开发

前端使用 React 和 TypeScript，桌面端使用 Tauri、Rust 和 SQLite。Android 通过 Java 和 WebView 运行本地界面，通过 HTTPS 访问云清单，云端使用托管的 Cloudflare Workers 与 D1。也可自行运行 Node.js 和 SQLite 账号服务。

开发环境需要 Node.js 22.23 或更新版本。以下命令从仓库根目录运行，默认在本机启动。

```sh
cd client
npm install
npm run build
npm test
cd ../sync
npm start
```

在浏览器打开 [本机账号服务](http://127.0.0.1:17832/)。构建桌面版还需对应平台的 Rust 与 Tauri 依赖。

| 目录 | 内容 |
| --- | --- |
| [client](client) | 多栏清单界面、桌面外壳、本机助手与测试 |
| [android](android) | APK 构建、系统文件选择和备份 |
| [cloud](cloud/README.md) | 网页登录、账号隔离、设备授权和云端回归测试 |
| [ops](ops/README.md) | 所有者后台、运营统计口径和用量预警 |
| [sync](sync/README.md) | 自建账号与同步服务 |
| [release](release/README.md) | 官网源文件、打包程序和校验清单 |

欢迎[提交问题或改进建议](https://github.com/RipWheeler-max/ToDoFlow/issues/new/choose)。请附平台、版本、操作步骤和预期结果，截图前遮住个人信息。历史改动见[更新记录](CHANGELOG.md)。

## 许可证

ToDoFlow 自有代码采用 [MIT 许可证](LICENSE)，允许使用、修改、分发和商业使用，请保留版权和许可声明。第三方依赖沿用各自的许可条款，见[第三方声明](THIRD_PARTY_NOTICES.md)。

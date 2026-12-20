<div align="center">
  <img src="client/public/icon-512.png" width="92" alt="ToDoFlow">
  <h1>ToDoFlow</h1>
  <p>把一个大项目，拆成今天能完成的下一步。</p>
  <p><a href="https://todoflow-next.teal-quail-5634.chatgpt.site/">官网与下载</a>　·　<a href="https://todoflow-cloud.teal-quail-5634.chatgpt.site/">登录云清单</a>　·　<a href="https://github.com/RipWheeler-max/ToDoFlow/releases">版本归档</a>　·　<a href="https://github.com/RipWheeler-max/ToDoFlow/issues">问题反馈</a></p>
</div>

ToDoFlow 是一款开源的多级待办应用。桌面版像文件夹一样逐栏展开项目，选中一个任务，下一栏就会显示它的子项。往下拆得再细，也能看见它属于哪个项目。手机上使用单栏，点底部路径即可回到任意上级。

比如筹备一次旅行。第一栏选「夏日旅行」，第二栏打开「行前准备」，第三栏勾掉「购买旅行保险」。把行前清单单独固定在桌面，订酒店时就能随手核对。想先试试手感，可以直接操作[官网上的示例清单](https://todoflow-next.teal-quail-5634.chatgpt.site/)，刷新即可重置。

## 选一个入口

| 平台 | 如何使用 | 数据与同步 |
| --- | --- | --- |
| [浏览器](https://todoflow-cloud.teal-quail-5634.chatgpt.site/) | 登录后直接使用，适配电脑和手机 | 同一账号跨浏览器同步 |
| [Windows 10/11 x64](https://todoflow-next.teal-quail-5634.chatgpt.site/files/ToDoFlow-Windows-x64-0.3.1.zip) | 完整解压，双击 ToDoFlow.exe。保留 DLL 和 agent 目录，需要 WebView2 | 云清单、本机离线、自建账号服务 |
| [macOS · Apple 芯片](https://todoflow-next.teal-quail-5634.chatgpt.site/files/ToDoFlow-macOS-arm64-0.3.1.zip) | 解压并将 ToDoFlow Next 拖入应用程序 | 云清单、本机离线、自建账号服务 |
| [Android 8+](https://todoflow-next.teal-quail-5634.chatgpt.site/files/ToDoFlow-Android-0.3.1.apk) | 安装 APK，需要较新的系统 WebView | 云清单、本机离线、JSON 备份 |

官网下载无需登录。Windows 包尚未进行代码签名，Mac 包为本地签名，未经 Apple 公证。Windows 和 Android 仍待真机验收。iOS 暂无独立安装包。下载后可核对[文件校验值](release/v0.3.1.json)。

## 日常使用

- **分层管理**　最多十层。项目与子项都可以完成，有未完成的子项时可以选择是否一并完成。
- **随手整理**　拖动排序、跨目录移动、记录备注、设置截止时间，或从已删除列表中恢复误删的分支。
- **桌面小窗**　只把正在做的分支固定在桌面。每个窗口可以单独调整透明度、背景和置顶状态。
- **接入本机助手**　用 AI 入口导入带缩进的清单，也可以主动开启 MCP 接口，授权可信的本机助手操作桌面本地清单。
- **保留自己的数据**　支持 JSON 备份与旧版 Mac 清单导入。旧版 Swift 应用独立保留。

## 连接云清单

1. 打开[云清单](https://todoflow-cloud.teal-quail-5634.chatgpt.site/)，选择「使用 ChatGPT 继续」。在 OpenAI 的登录页输入邮箱或选择 Google，沿用注册 ChatGPT 时的方式。
2. 在另一台设备的浏览器登录同一账号。首次使用是空清单。已有本地数据时，先导出 JSON，再在网页「同步与备份」中预览并恢复。
3. 在 Windows、Mac 或 Android 应用点「登录 → 邮箱或 Google 登录」，从系统浏览器进入云清单。点「我的云清单 → 连接设备」，输入设备名称并生成密钥。回到应用粘贴密钥，点「连接云清单」。首次连接不会自动上传本地清单。
4. 每台设备单独授权。密钥有效期 7 天，可提前撤销。密钥仅显示一次，持有人可读写清单，切勿发给他人或贴进问题反馈。密钥仅保存在运行中的应用内，完全退出应用后需重新粘贴。

桌面端「本机体验」的账号只保存在本机。公开云清单、独立的私人部署和自建账号服务分别存储数据。切换到不同账号或恢复备份前，先导出当前清单。详见[使用指南](docs/guide.md)和[隐私说明](https://todoflow-cloud.teal-quail-5634.chatgpt.site/privacy)。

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
| [sync](sync/README.md) | 自建账号与同步服务 |
| [release](release/README.md) | 官网源文件、打包程序和校验清单 |

欢迎[提交问题或改进建议](https://github.com/RipWheeler-max/ToDoFlow/issues/new/choose)。请附平台、版本、操作步骤和预期结果，截图前遮住个人信息。历史改动见[更新记录](CHANGELOG.md)。

## 许可证

ToDoFlow 自有代码采用 [MIT 许可证](LICENSE)，允许使用、修改、分发和商业使用，请保留版权和许可声明。第三方依赖沿用各自的许可条款，见[第三方声明](THIRD_PARTY_NOTICES.md)。

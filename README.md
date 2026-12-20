# ToDoFlow Next 0.3.0

## [下载体验版](https://todoflow-next.teal-quail-5634.chatgpt.site/)

- Windows 10/11 x64 用户完整解压 ZIP，保留 DLL 和 agent 文件夹，双击 ToDoFlow.exe。需要 Edge WebView2 运行时。清单离线可用，程序尚未进行 Windows 代码签名。
- Apple 芯片 Mac 用户解压 ZIP，将 ToDoFlow Next 拖入应用程序。本地签名，未通过 Apple 公证。旧版 ToDoFlow 保持独立。
- Android 8 及以上用户使用 APK，需较新的系统 WebView。只支持离线清单，可在「更多操作 → 同步与备份」导出 JSON。卸载、清除数据或换机前请先导出。
- 官网只公开三个体验包和示例，未提供公共账号服务。iOS 保留预览。

## 桌面账号第一次使用

1. 打开 Mac 或 Windows 应用，点右上角「登录 → 注册」。本机体验需要 Node.js 22.23 或更新版本，账号只保存在当前电脑。用户名支持中文，密码 12 到 128 个字符。本版没有找回密码功能，请妥善保存。
2. 登录后新建项目。要在同一台 Mac 的浏览器检查联动，点用户名，复制服务地址，在浏览器打开并登录同一账号。电脑应用关闭后，这个临时地址会停止工作，下次启动时地址可能变化。
3. 如需把新版本机清单复制到空账号，点用户名，再点「从本机清单开始同步」，核对并确认。服务器已有数据时不会覆盖。退出登录后返回原本机清单。
4. 在「账号与设备」查看会话，可移除另一台设备。改密码会退出所有会话。应用完全退出后需重新登录。浏览器登录状态按标签页保存，服务器会话最长 7 天。

## 如何让不同设备共享清单

需要一台设备都能访问的常开服务器。按 sync/README.md 启动 HTTPS 账号服务。在桌面应用选择「登录 → 账号服务 → 其他服务器」，填写该服务的 HTTPS 根地址。Windows、iPhone 和 Android 可以在浏览器访问相同的 HTTPS 地址。只注册一次，之后在各端登录同一账号。没有默认公网服务器。

每台电脑各自选择「本机体验」会生成互相独立的账号库。已有本机体验账号要迁移到新服务时，可先导出备份，再到新服务器的空账号确认恢复。不要在多台设备间直接拷贝运行中的 SQLite 文件。

| 入口 | 用途 | 数据位置 |
| --- | --- | --- |
| Windows 和 Mac 桌面应用 | 本机清单、账号登录、桌面小窗、四端预览 | 应用数据目录或登录的服务器 |
| Account-Windows.cmd | 使用 Edge 独立窗口或默认浏览器测试账号，需要 Node.js 22.23 或更新版本 | Windows 用户的 LocalAppData 下 ToDoFlow Next/AccountService |
| Account-Mac.command | 启动独立网页账号服务，使用固定端口 17832 | 解压目录下的 .runtime-server |
| Start-Windows.cmd 或 Start-Mac.command | 开启旧的免登录网页演示，端口 17831。仅用于演示 | 解压目录下的 .runtime |
| ToDoFlow-Next.html | 双击直接使用离线清单，不能登录账号 | 当前浏览器的 IndexedDB |

以下说明仅适用于源码目录中的 Account-Windows.cmd。运行脚本后保留终端窗口，浏览器未自动打开时访问 http://127.0.0.1:17832/ 。其他设备无法访问这个回环地址。使用远端已有服务器时，直接在浏览器访问该服务器即可，客户端无须安装 Node.js。不要转发免登录演示端口。

离线版请固定文件位置并用同一浏览器打开。浏览器限制本地存储或禁止弹窗时，部分功能无法使用。移动文件、清理浏览数据或更换电脑前，请先导出 JSON。离线版不访问服务器，桌面置顶和本机 Agent 连接需要桌面应用。

## 常用操作

- 点击名称逐层进入，点击圆圈完成。遇到还有未完成子项的分支，可选择仅完成本项或连同子项完成。
- 拖住标题调整顺序。跨栏拖动可改变层级，也可用「更多 → 移动到」。最多十层。
- 点栏头图钉固定到桌面。各个小窗可分别设置背景、透明度和置顶。双击分隔线恢复自动列宽。
- 手机布局使用单栏、底部路径和加号。右下角「更多操作」提供撤销、已删除、同步和切换布局等入口。
- 点「AI」导入有缩进的清单。Agent 接口默认关闭。需要时在桌面应用中为可信的本机客户端开启，使用 Node.js 22.23 或更新版本。客户端注册需要单独确认，连接服务时 Agent 仍只操作桌面本机清单。

## 迁移和备份

旧 Swift 应用可继续单独使用。新版不会扫描或覆盖旧数据库。通过「同步与备份」先导出当前清单，再选旧版格式 1、2 或新版 JSON 备份。确认前可选择恢复背景、栏宽、卡片高度、选中位置和固定小窗。桌面和离线版的恢复会替换当前清单。服务器恢复会把备份以外的现有分支移入已删除。

本机自定义图片、窗口外观和连接密钥不参与网络同步。备份可能包含备注、图片和已删除的内容，请保存在私有位置。跨设备同步限 5000 项，单次清单请求最大 1 MiB。遇到冲突提示时可先导出草稿。

## 开发和构建

项目使用 React、TypeScript、Tauri、Rust 和 SQLite。压缩包内有已构建的网页资源，启动本地服务无需安装 npm 依赖。重新构建客户端时，在 client 目录运行以下命令。

```sh
npm install
npm test
npm run portable
cd src-tauri
cargo test --lib
```

- 在 Mac 的 client 目录运行 `npm run tauri -- build --bundles app`。本次提供的 Mac 包使用本机临时签名，未经过 Apple 公证。
- 在准备好 Rust MSVC、Visual Studio C++ 构建工具、WebView2 和 Node.js 的 Windows 开发机运行 Build-Windows.cmd。Start-Windows.cmd 用来打开网页演示。
- Android 体验版使用系统 WebView。在 client 执行 npm run portable，再按 [发布说明](release/README.md) 编译签名 APK。iPhone 继续保留布局预览。
- 不要将 .runtime、.runtime-server、SQLite 数据库、设备密钥、TLS 私钥或用户备份打进发布包。

本版尚未在 Windows、iPhone 或 Android 真机上验收。发布和回退流程见 [release/README.md](release/README.md)，完整改动见 [CHANGELOG.md](CHANGELOG.md)。

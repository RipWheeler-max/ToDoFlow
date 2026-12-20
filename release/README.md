# ToDoFlow 下载与版本管理

[公开下载页](https://todoflow-next.teal-quail-5634.chatgpt.site/) · [在线发布清单](https://todoflow-next.teal-quail-5634.chatgpt.site/release.json) · [问题跟踪](https://github.com/RipWheeler-max/ToDoFlow/issues)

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

<div align="center">
  <img src="client/public/icon-512.png" width="92" alt="ToDoFlow">
  <h1>ToDoFlow</h1>
  <p>把一个大项目，拆成今天能完成的下一步。</p>
  <p>
    <a href="https://github.com/RipWheeler-max/ToDoFlow/releases/tag/v0.4.10-preview.18">下载最新版</a>
    ·
    <a href="https://github.com/RipWheeler-max/ToDoFlow/issues">提交 Issue</a>
    ·
    <a href="https://github.com/RipWheeler-max/ToDoFlow/pulls">提交 PR</a>
    ·
    <a href="docs/guide.md">使用指南</a>
  </p>
</div>

> **项目状态说明（2026-12-30）**
>
> 作者目前已**停止主动开发**，并已**下线作者托管的云同步服务**（原 `todoflow-cloud.roguesky029.workers.dev` 与旧静态演示站不再提供服务）。
>
> 本仓库将继续以 **MIT 协议保持开源**，不会归档为只读。**欢迎自由使用、Fork、提 Issue 或提交 PR**——有问题作者看到仍会回复说明。
>
> - **直接使用**：无需任何后端，下载下方安装包即可作为**本地离线版**直接使用（支持 JSON 备份与恢复）。
> - **跨端同步**：如需多端同步，可参照 [cloud/README.md](cloud/README.md) 部署你自己的 Cloudflare Workers + D1 服务，或参照 [sync/README.md](sync/README.md) 运行本地 Node.js + SQLite 账号服务。

---

ToDoFlow 是一款开源的多级待办应用，同时提供独立的轻量化 **Todo** 清单与支持十层拆分的 **项目** 管理。桌面端像文件夹一样逐栏展开项目，选中任务即在下一栏显示子项；Android 端可在同一页展开多级子项、自由拖动排序，并针对大拇指单手操作做了大量动效与细节打磨。

## Android 界面预览（`0.4.14`）

<div align="center">
  <table>
    <tr>
      <td align="center">
        <img src="docs/images/android-todo.png" width="260" alt="ToDoFlow Android Todo 列表">
        <br>
        <sub><b>Todo 列表</b>：卡片配色 · 备注角标 · 悬浮加号</sub>
      </td>
      <td align="center">
        <img src="docs/images/android-project.png" width="260" alt="ToDoFlow Android 项目详情">
        <br>
        <sub><b>项目详情</b>：十层拆分 · 独立进度条开关 · 查看备注</sub>
      </td>
    </tr>
  </table>
  <sub>以上截图采集自 Android <code>0.4.14</code> 同源界面预览（使用示例数据，不含个人数据）。</sub>
</div>

## 最新开源版本

当前公开最终测试版发布在 GitHub Releases（仅保留此单一最新 Release）：[**`v0.4.10-preview.18`**](https://github.com/RipWheeler-max/ToDoFlow/releases/tag/v0.4.10-preview.18)

| 平台 | 版本 | 下载文件 | 使用说明 |
| --- | --- | --- | --- |
| **Android 8+** | **`0.4.14`**（`versionCode 414`） | [ToDoFlow-Android-0.4.14.apk](https://github.com/RipWheeler-max/ToDoFlow/releases/download/v0.4.10-preview.18/ToDoFlow-Android-0.4.14.apk) | 直接安装即可离线使用；支持 JSON 备份与导入 |
| **Windows 10/11 x64（安装版）** | **`0.4.10`** | [ToDoFlow-Windows-x64-setup.exe](https://github.com/RipWheeler-max/ToDoFlow/releases/download/v0.4.10-preview.18/ToDoFlow-Windows-x64-setup.exe) | 双击安装（未代码签名，需要 WebView2） |
| **Windows 10/11 x64（便携版）** | **`0.4.10`** | [ToDoFlow-Windows-x64-0.4.10.zip](https://github.com/RipWheeler-max/ToDoFlow/releases/download/v0.4.10-preview.18/ToDoFlow-Windows-x64-0.4.10.zip) | 完整解压后运行 `ToDoFlow.exe`，保留 DLL 和 `agent` 目录 |
| **macOS · Apple 芯片** | **`0.4.10`** | [ToDoFlow-macOS-arm64-0.4.10.zip](https://github.com/RipWheeler-max/ToDoFlow/releases/download/v0.4.10-preview.18/ToDoFlow-macOS-arm64-0.4.10.zip) | 解压并将 `ToDoFlow Next` 拖入应用程序（本地签名，未公证） |

> 注：iOS 暂无独立安装包。

## 核心功能

- **Todo 与项目双模式**：既有随手记下的独立 `Todo` 列表（支持 `默认 + 9 款` 柔和卡片配色），也有最多支持 **十层** 嵌套的 `项目` 树。
- **本地优先秒开与离线可用**：
  - 本机离线模式无需注册登录即可直接使用；
  - 对接入自建云服务的账号，客户端按账号空间隔离缓存快照（Android IndexedDB / 桌面 SQLite / 网页 `localStorage`），启动瞬时打开并在后台静默增量同步，离线编辑联网后自动补传。
- **丝滑拖动排序与触控体验**：
  - Android 端长按卡片浮起自由拖动（缓存坐标、零强制重排、速度倾角阻尼、落位帧同步零刷新）；
  - 底部 4 栏（`Todo` / `项目` / `今天` / `我的`）支持 1:1 跟手左右滑动切换与滑动胶囊分段器；
  - 右下角拇指悬浮 `＋` 与底部快捷输入面板（支持 `今天` / `明天` 快捷截止日、0ms 乐观渲染收起）。
- **每项目独立控制进度条**：在每个项目的 `···` 菜单或「编辑详情」弹窗中可单独显示或隐藏进度条；隐藏时连同「进行中 / 已完成 / 已暂停」状态栏一并收起（Android 菜单内保留完成/重开）。
- **备注角标与全高放大编辑**：手机端 `Todo`、`项目` 与子项备注均收起为标题旁可点击角标（项目详情头部为「查看备注」胶囊）；编辑弹窗支持一键「放大 / 返回详情」全高阅读与编辑，并修复窄屏/键盘下日期选择器被底部遮挡的问题。
- **今天视图与自定义月历**：汇总逾期和今天到期的事项（跳过暂停/已完成/已删除），截止日期提供「今天 / 明天 / 下周 / 清除」与内联月历。
- **桌面多栏与固定小窗**：桌面端可并排展开多级栏目，把任意项目或分支固定为独立置顶小窗，自定义背景、柔化、透明度与深色模式。
- **AI 清单导入与本机 MCP**：支持粘贴带缩进的 Markdown 清单直接批量生成层级任务；桌面端支持主动开启本机 MCP 接口，供 Codex / Antigravity 等可信本机助手读写本地清单。
- **完整的自建账号与同步体系**：`cloud/` 包含四端统一的邮箱注册/登录（密码 + 6 位验证码、忘记密码重置）、90 天活跃自动滑动续期、设备管理、首次登录双向合并与冲突逐项选择、运营后台 `/?admin`（保留原有管理鉴权）。
- **数据完全归你**：随时导出 / 导入 JSON 备份（包含项目结构、备注、外观布局与每项目进度条显示偏好），兼容旧版 Mac 清单格式。

## 本地运行与参与开发

技术栈：
- **前端**：React + TypeScript + Vite
- **桌面端**：Tauri v2 + Rust + SQLite
- **Android**：Java + Android WebView + Keystore AES-256-GCM 凭据加密
- **自建云端**：Cloudflare Workers + D1（[`cloud/`](cloud/README.md)）
- **自建局域网 / 服务器同步**：Node.js + SQLite（[`sync/`](sync/README.md)）

环境要求：Node.js 22.23 或更高版本（构建桌面端还需对应平台的 Rust 与 Tauri 依赖）。

```sh
# 1. 前端与本机测试
cd client
npm install
npm test
npm run build

# 2. 启动本机 Node.js + SQLite 账号与同步服务
cd ../sync
npm start
```

| 目录 | 内容 |
| --- | --- |
| [client](client) | 多栏清单界面、Android 界面、桌面 Tauri 外壳、本机 MCP 助手与单元测试 |
| [android](android) | Android APK 构建脚本、`MainActivity` / `CloudTransport`、版本与清单配置 |
| [cloud](cloud/README.md) | Cloudflare Workers + D1 自建云端、邮箱注册登录、设备授权与回归测试 |
| [sync](sync/README.md) | 独立 Node.js + SQLite 同步服务 |
| [ops](ops/README.md) | 所有者运营后台与统计口径 |
| [docs](docs/guide.md) | 使用指南与[维护交接](docs/maintenance.md) |
| [release](release/README.md) | 发布校验脚本与版本管理说明 |

完整改动历程见 [CHANGELOG.md](CHANGELOG.md)。

## 反馈与贡献

- 欢迎提交 [Issue](https://github.com/RipWheeler-max/ToDoFlow/issues/new/choose) 或 [Pull Request](https://github.com/RipWheeler-max/ToDoFlow/pulls)。
- 提问或报 Bug 时请尽量附上平台、版本号、复现步骤与预期结果；贴截图前请注意遮挡个人隐私信息。

## 许可证

ToDoFlow 自有代码采用 [MIT 许可证](LICENSE)，允许自由使用、修改、分发和商业使用，请保留版权和许可声明。第三方依赖沿用各自的许可条款，见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

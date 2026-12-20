# ToDoFlow Next 0.3.0 账号与同步服务

## 本机体验

从 Git 克隆后，请先在 client 目录运行 npm install 和 npm run build。然后在 sync 目录用 Node.js 22.23 或更新版本运行 `npm start`，也可以在上级目录执行 Account-Windows.cmd 或 Account-Mac.command。默认只监听本机 127.0.0.1 的 17832 端口。浏览器访问 http://127.0.0.1:17832/ ，选择注册。Mac 应用也可选「其他服务器」并输入这个地址。

Mac 应用自带的「本机体验」会启动独立的子进程，数据位于应用数据目录内，端口由系统分配。可以在账号面板复制本次启动的地址。固定端口的独立服务与它各自保管账号。

## 多台设备共用一个服务

只需一台常开的服务器。用同一个私有数据目录先启动本地服务，注册自己的账号，按 Ctrl+C 停止。再用可信的域名证书与私钥启动 HTTPS 服务，其他设备不用开放注册。以下路径和地址需要换成服务器的真实配置。私钥和数据目录放在网页目录以外。

```sh
cd sync
export TODOFLOW_NEXT_DATA="$HOME/.todoflow-server"
export PORT=17832
TODOFLOW_BIND=127.0.0.1 TODOFLOW_REGISTER=1 node local/host.mjs
```

注册完成并停止后，在同一个终端继续运行以下命令。

```sh
export TODOFLOW_TLS_CERT=/private/path/to/fullchain.pem
export TODOFLOW_TLS_KEY=/private/path/to/key.pem
export TODOFLOW_BIND=192.168.1.20
export TODOFLOW_REGISTER=0
node local/host.mjs
```

- 浏览器打开证书对应的域名，例如 `https://todo.example.com:17832/`。Mac 或 Windows 桌面端在「其他服务器」中填相同地址。iPhone 和 Android 可使用移动浏览器。请勿跳过证书验证。
- 不绑定回环地址时，服务要求同时配置证书与私钥，默认关闭注册。若开放注册，所有能访问服务的人都可创建账号。注册完毕后关停注册并重启，已有账号仍可登录。端口 17831 留给本机演示。
- 服务器建议只对受信任的网络开放。不要暴露整个项目目录、数据库、私钥、账号备份或免登录预览。服务以单进程运行。要修改地址或搬迁主机，先停止服务并完整备份私有数据目录。
- 新服务器初始为空。请在一台设备上导入一次，其他设备登录后等待同步。若发生冲突，先将草稿导出，再处理版本差异。

## 账号和数据

- 用户名 3 到 40 个字符，做 Unicode NFKC 规范化并统一为小写。密码 12 到 128 个字符，去掉首尾空白后至少 8 个字符。没有邮件、短信和密码找回功能。
- accounts.sqlite 保存账号、随机盐、scrypt 校验值、会话摘要、设备名称和时间。每个账号最多 24 个有效会话，单次会话最长 7 天。改密会清退所有会话。「已登录设备」按登录会话计数，同一台电脑可以出现多次。撤销会在后续请求生效，无法远程清除已经下载或导出的数据。
- users 目录按账号 UUID 分库存储。会话决定可访问的数据库。清单包括项目层级、备注、状态、截止时间、颜色、图标、顺序与已删除记录。窗口位置、壁纸及本机图片留在设备上。数据库没有端到端加密，请保护磁盘及备份。
- 默认数据目录为解压目录的 .runtime-server。Windows 的 Account-Windows.cmd 默认使用 %LOCALAPPDATA%\ToDoFlow Next\AccountService。可用 TODOFLOW_NEXT_DATA 指定位置。脚本运行和命令行运行时，请使用同一目录以访问相同账号。
- POST /v1/auth/register 和 /v1/auth/login 接收 JSON 字段 username、password 和 device。返回的 token 仅供该会话用作 Bearer 凭据。GET /v1/auth/me 和 /devices 查询账号及会话。POST /v1/auth/revoke 接收 id，/password 接收 password 与 next，/logout 接收空对象。
- GET /v1/sync 获取当前版本和清单。PUT 提交 base、op、items，同一个最近请求可幂等重试。版本冲突返回 409，结构无效返回 422。清单最多 5000 项，单次请求不超过 1 MiB。认证请求上限 4096 字节。

## 兼容入口

设备密钥只连接独立的旧清单 dev.sqlite。登录账号和密钥清单互不相通。原有 device.key 或 TODOFLOW_HASHES 继续生效。设备管理命令依次为 `node local/devices.mjs add Mac`、`node local/devices.mjs list` 和 `node local/devices.mjs revoke DEVICE_ID`。生成的密钥只显示一次，请私下保存。

worker/index.js 单独发布时只支持设备密钥和 DB 绑定。账号服务使用 Node 入口 local/host.mjs。构建命令不会自动部署。npm run preview 在独立 .runtime 目录启动免登录演示，不可用作共享账号服务。

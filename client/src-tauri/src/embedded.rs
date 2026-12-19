use crate::{err, node_binary, Data, Result};
use std::{
    io::{BufRead, BufReader},
    process::{Child, Command, Stdio},
    sync::Mutex,
};
use tauri::Manager;
#[derive(Default)]
pub struct Server(Mutex<Option<(Child, u16)>>);

#[tauri::command]
pub async fn start_account_server(app: tauri::AppHandle) -> Result<String> {
    #[cfg(mobile)]
    return Err("请连接已启动的同步服务器".into());
    #[cfg(desktop)]
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<Server>();
        let mut handle = state.0.lock().map_err(err)?;
        let url = |port: u16| format!("http://127.0.0.1:{port}/v1/sync");
        if let Some((child, port)) = handle.as_mut() {
            if child.try_wait().map_err(err)?.is_none() {
                return Ok(url(*port));
            }
        }
        let folder = app
            .state::<Data>()
            .0
            .parent()
            .ok_or("缺少应用数据目录")?
            .join("accounts");
        let script = app
            .path()
            .resource_dir()
            .map_err(err)?
            .join("agent/server/sync/local/embedded.mjs");
        if !script.is_file() {
            return Err("账号服务未包含在安装包中".into());
        }
        let mut command = Command::new(node_binary(&app));
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x08000000);
        }
        let mut child = command
            .arg(script)
            .arg(folder)
            .env_remove("NODE_OPTIONS")
            .env_remove("NODE_PATH")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|_| "本机账号服务需要 Node.js 22.23 或更新版本，也可以直接连接其他服务器")?;
        let stdout = child.stdout.take().ok_or("启动服务失败")?;
        let (tx, rx) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            let mut reader = BufReader::new(stdout);
            let mut first = String::new();
            let _ = reader.read_line(&mut first);
            let _ = tx.send(first.trim().parse::<u16>().ok());
        });
        if let Ok(Some(port)) = rx.recv_timeout(std::time::Duration::from_secs(6)) {
            if port > 0 {
                *handle = Some((child, port));
                return Ok(url(port));
            }
        }
        let _ = child.kill();
        let _ = child.wait();
        Err("本机服务启动失败，请检查 Node.js 版本和目录权限".into())
    })
    .await
    .map_err(err)?
}

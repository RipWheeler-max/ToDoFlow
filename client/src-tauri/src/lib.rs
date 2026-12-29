mod embedded;
#[cfg(desktop)]
mod frames;
use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};
use serde_json::{json, Value};
use std::{
    path::PathBuf,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{Emitter, Manager};
type Result<T> = std::result::Result<T, String>;
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
struct Data(PathBuf);
fn open(path: &PathBuf) -> Result<Connection> {
    let db = Connection::open(path).map_err(err)?;
    db.busy_timeout(Duration::from_secs(4)).map_err(err)?;
    Ok(db)
}
fn setup_db(path: &PathBuf) -> Result<()> {
    let db = open(path)?;
    db.execute_batch("PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS workspace(id INTEGER PRIMARY KEY CHECK(id=1),revision INTEGER NOT NULL CHECK(revision>0),last_op TEXT NOT NULL,payload TEXT NOT NULL,changed_ms INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS recovery(id INTEGER PRIMARY KEY, payload TEXT NOT NULL);
    DROP TRIGGER IF EXISTS keep_last;
    CREATE TRIGGER keep_last AFTER UPDATE OF payload ON workspace WHEN OLD.payload != NEW.payload
      BEGIN INSERT INTO recovery (id,payload) VALUES(1,OLD.payload) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload; END;").map_err(err)
}
#[tauri::command]
async fn snapshot(state: tauri::State<'_, Data>, known: i64) -> Result<Value> {
    let path = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || read_snapshot(&path, known))
        .await
        .map_err(err)?
}

fn read_snapshot(path: &PathBuf, known: i64) -> Result<Value> {
    let db = open(path)?;
    let row = db
        .query_row(
            "SELECT revision,CASE WHEN revision!=?1 THEN payload END FROM workspace WHERE id=1",
            [known],
            |r| Ok((r.get::<_, i64>(0)?, r.get::<_, Option<String>>(1)?)),
        )
        .optional()
        .map_err(err)?;
    match row {
        None => Ok(json!({"revision":0,"items":[]})),
        Some((_, None)) => Ok(Value::Null),
        Some((r, Some(data))) => {
            Ok(json!({"revision":r,"items":serde_json::from_str::<Value>(&data).map_err(err)?}))
        }
    }
}
fn store(path: &PathBuf, body: &str) -> Result<i64> {
    if body.len() > 1048576 {
        return Err("超出同步大小限制".into());
    }
    let v: Value = serde_json::from_str(body).map_err(err)?;
    let base = v["base"].as_i64().ok_or("无效版本")?;
    let op = v["op"].as_str().ok_or("无效操作")?;
    let items = v["items"].as_array().ok_or("无效清单")?;
    if items.len() > 5000 || base < 0 || base >= 9007199254740991 || op.len() != 36 {
        return Err("无效请求".into());
    }
    let payload = serde_json::to_string(items).map_err(err)?;
    let mut db = open(path)?;
    let tx = db
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(err)?;
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(err)?
        .as_millis() as i64;
    let (revision, last, prev) = tx
        .query_row(
            "SELECT revision,last_op,payload FROM workspace WHERE id=1",
            [],
            |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                ))
            },
        )
        .optional()
        .map_err(err)?
        .unwrap_or_default();
    if op == last && base + 1 == revision && prev == payload {
        return Ok(revision);
    }
    if revision != base || op == last {
        return Err("stale".into());
    }
    tx.execute("INSERT INTO workspace VALUES(1,?1,?2,?3,?4) ON CONFLICT(id) DO UPDATE SET revision=?1,last_op=?2,payload=?3,changed_ms=?4",params![base+1,op,payload,now]).map_err(err)?;
    tx.commit().map_err(err)?;
    Ok(base + 1)
}
#[tauri::command]
fn commit(app: tauri::AppHandle, state: tauri::State<Data>, body: String) -> Result<i64> {
    let revision = store(&state.0, &body)?;
    let _ = app.emit("changed", revision);
    Ok(revision)
}
#[tauri::command]
fn setting(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    state: tauri::State<Data>,
    key: String,
    value: Option<String>,
) -> Result<Option<String>> {
    if key == SESSION_KEY {
        return Err("保留设置项".into());
    }
    let db = open(&state.0)?;
    if let Some(s) = value {
        // Never reassign a device's first automatic import to a different account.
        let sql = if key == "first-sync-owner" {
            "INSERT OR IGNORE INTO settings VALUES(?1,?2)"
        } else {
            "INSERT OR REPLACE INTO settings VALUES(?1,?2)"
        };
        db.execute(
            sql,
            params![key, s],
        )
        .map_err(err)?;
        if key.ends_with("pins")
            || key.ends_with("extras")
            || (window.label() == "main" && key.contains("prefs-pin-"))
        {
            let _ = app.emit("settings-changed", &key);
        }
        return Ok(None);
    }
    db.query_row("SELECT value FROM settings WHERE key=?1", [key], |r| {
        r.get(0)
    })
    .optional()
    .map_err(err)
}
#[tauri::command]
fn info(app: tauri::AppHandle, state: tauri::State<Data>) -> Value {
    json!({"db":state.0,"version":app.package_info().version.to_string(),"os":std::env::consts::OS,
           "node":node_binary(&app),"script":app.path().resource_dir().ok().map(|p|p.join("agent/stdio.mjs")),"executable":std::env::current_exe().ok()})
}
#[tauri::command]
async fn export_backup(data: String) -> Result<bool> {
    #[cfg(any(target_os = "macos", target_os = "windows"))]
    {
        let choice = rfd::AsyncFileDialog::new()
            .set_file_name("ToDoFlow-Next.json")
            .add_filter("JSON", &["json"])
            .save_file()
            .await;
        if let Some(file) = choice {
            file.write(data.as_bytes()).await.map_err(err)?;
            return Ok(true);
        }
    }
    Ok(false)
}
#[cfg(desktop)]
fn reveal(window: &tauri::WebviewWindow) -> Result<()> {
    if !window.is_visible().map_err(err)? {
        window.show().map_err(err)?;
    }
    if window.is_minimized().map_err(err)? {
        window.unminimize().map_err(err)?;
    }
    if !window.is_focused().map_err(err)? {
        window.set_focus().map_err(err)?;
    }
    Ok(())
}

#[tauri::command]
async fn panel(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    action: String,
    id: String,
    title: String,
) -> Result<()> {
    #[cfg(desktop)]
    {
        let is_id = |v: &str| {
            v == "root" || (v.len() == 36 && v.chars().all(|c| c.is_ascii_hexdigit() || c == '-'))
        };
        let main = app.get_webview_window("main").ok_or("找不到主窗口")?;
        match action.as_str() {
            "show" => {
                reveal(&main)?;
                if is_id(&id) {
                    main.emit("navigate", id).map_err(err)?
                }
            }
            "hide" => main.hide().map_err(err)?,
            "close" => {
                if window.label() != "main" {
                    window.close().map_err(err)?
                }
            }
            "top" => window.set_always_on_top(id == "true").map_err(err)?,
            "width" => {
                let w = id.parse::<f64>().map_err(err)?.clamp(188., 3500.);
                let h = window.inner_size().map_err(err)?.height as f64
                    / window.scale_factor().map_err(err)?;
                window
                    .set_size(tauri::LogicalSize::new(w, h))
                    .map_err(err)?
            }
            "unpin" if is_id(&id) => {
                if let Some(w) = app.get_webview_window(&format!("pin-{id}")) {
                    w.close().map_err(err)?
                }
            }
            "pin" | "preview" => {
                let pin = action == "pin";
                if (pin && !is_id(&id))
                    || (!pin && !matches!(id.as_str(), "ios" | "android" | "windows" | "mac"))
                {
                    return Err("无效窗口".into());
                }
                let key = format!("{action}-{id}");
                if let Some(w) = app.get_webview_window(&key) {
                    return reveal(&w);
                }
                let phone = id == "ios" || id == "android";
                let (width, height) = if pin {
                    (308., 480.)
                } else if phone {
                    (390., 700.)
                } else {
                    (1060., 640.)
                };
                let mut builder = tauri::WebviewWindowBuilder::new(
                    &app,
                    &key,
                    tauri::WebviewUrl::App(format!("index.html?{action}={id}").into()),
                )
                .title(title)
                .inner_size(width, height)
                .min_inner_size(if pin { 188. } else { 320. }, 280.)
                .resizable(true);
                if pin {
                    builder = builder.decorations(false).transparent(true);
                }
                let w = builder.build().map_err(err)?;
                frames::attach(&w);
                {
                    let a = app.clone();
                    w.on_window_event(move |event| {
                        if matches!(event, tauri::WindowEvent::Destroyed) {
                            if pin {
                                let _ = a.emit("unpinned", id.clone());
                            }
                            if a.webview_windows().len() <= 1 {
                                if let Some(main) = a.get_webview_window("main") {
                                    let _ = main.show();
                                }
                            }
                        }
                    });
                }
            }
            _ => return Err("不支持此操作".into()),
        }
    }
    Ok(())
}

#[tauri::command]
async fn sync_request(
    url: String,
    token: String,
    body: Option<String>,
    known: Option<i64>,
) -> Result<Value> {
    transport(url, token, body, known, None).await
}

#[tauri::command]
async fn auth_request(
    url: String,
    action: String,
    token: String,
    body: Option<String>,
) -> Result<Value> {
    if !matches!(
        action.as_str(),
        "config"
            | "email-send"
            | "email-login"
            | "email-reset"
            | "login"
            | "register"
            | "usage"
            | "redeem"
            | "me"
            | "devices"
            | "logout"
            | "revoke"
            | "password"
    ) || body.as_ref().is_some_and(|s| s.len() > 4096)
        || matches!(action.as_str(), "config" | "me" | "devices") != body.is_none()
    {
        return Err("账号请求无效".into());
    }
    transport(url, token, body, None, Some(&action)).await
}
const CLOUD_ORIGIN: &str = "https://todoflow-cloud.roguesky029.workers.dev/";
async fn transport(
    url: String,
    token: String,
    body: Option<String>,
    known: Option<i64>,
    auth: Option<&str>,
) -> Result<Value> {
    use http_body_util::{BodyExt, Full, Limited};
    use hyper::{body::Bytes, Request, Uri};
    if (token.starts_with("tfd_") || matches!(auth, Some("redeem" | "usage")))
        && url != format!("{CLOUD_ORIGIN}v1/sync")
    {
        return Err("请使用指定的云清单服务".into());
    }
    let uri = url.parse::<Uri>().map_err(err)?;
    if (uri.scheme_str() != Some("https")
        && !(uri.scheme_str() == Some("http")
            && matches!(uri.host(), Some("127.0.0.1") | Some("localhost"))))
        || uri.path() != "/v1/sync"
        || uri.query().is_some()
        || uri.authority().is_none_or(|v| v.as_str().contains('@'))
    {
        return Err("请使用 HTTPS 或本机同步地址".into());
    }
    let public_auth = matches!(
        auth,
        Some("config" | "email-send" | "email-login" | "email-reset" | "register" | "login" | "redeem" | "usage")
    );
    let local_preview =
        auth.is_none() && url == "http://127.0.0.1:17831/v1/sync" && token.is_empty();
    if !local_preview
        && !public_auth
        && (!(43..=128).contains(&token.len())
            || !token
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_'))
    {
        return Err("设备密钥格式有误".into());
    }
    let tls = hyper_rustls::HttpsConnectorBuilder::new()
        .with_webpki_roots()
        .https_or_http()
        .enable_http1()
        .build();
    let client = hyper_util::client::legacy::Client::builder(hyper_util::rt::TokioExecutor::new())
        .build::<_, Full<Bytes>>(tls);
    let uri = if let Some(action) = auth {
        let mut parts = uri.into_parts();
        parts.path_and_query = Some(format!("/v1/auth/{action}").parse().map_err(err)?);
        Uri::from_parts(parts).map_err(err)?
    } else {
        uri
    };
    let mut req = Request::builder()
        .uri(uri)
        .method(if body.is_none() {
            "GET"
        } else if auth.is_some() {
            "POST"
        } else {
            "PUT"
        })
        .header("Content-Type", "application/json");
    req = if public_auth {
        req
    } else if local_preview {
        req.header("X-ToDoFlow", "local")
    } else {
        req.header("Authorization", format!("Bearer {token}"))
    };
    if let Some(value) = known.filter(|n| *n >= 0 && body.is_none()) {
        req = req.header("X-ToDoFlow-Revision", value);
    }
    let req = req
        .body(Full::new(Bytes::from(body.unwrap_or_default())))
        .map_err(err)?;
    let wait_secs = if auth.is_some() { 20 } else { 12 };
    tokio::time::timeout(Duration::from_secs(wait_secs),async move{
        let res=client.request(req).await.map_err(|_|"无法连接同步服务")?;
        let status=res.status().as_u16();
        let bytes=Limited::new(res.into_body(),1_100_000).collect().await.map_err(|_|"响应异常")?.to_bytes();
        Ok(json!({"status":status,"data":serde_json::from_slice::<Value>(&bytes).map_err(|_|"响应无效")?}))
    }).await.map_err(|_|"同步超时")?
}

#[tauri::command]
fn open_cloud(challenge: Option<String>) -> Result<()> {
    let base = CLOUD_ORIGIN;
    match challenge {
        None => launch_url(base),
        Some(s) if s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit()) =>
            launch_url(&format!("{base}#pair={s}")),
        _ => Err("无效的设备授权请求".into()),
    }
}
#[tauri::command]
fn open_release(github: bool) -> Result<()> {
    launch_url(if github {
        "https://github.com/RipWheeler-max/ToDoFlow/releases"
    } else {
        "https://todoflow-next.teal-quail-5634.chatgpt.site/#downloads"
    })
}
#[tauri::command]
async fn check_release(github: bool) -> Result<Value> {
    use http_body_util::{BodyExt, Empty, Limited};
    use hyper::{body::Bytes, Request};
    let url = if github {
        "https://api.github.com/repos/RipWheeler-max/ToDoFlow/releases?per_page=10"
    } else {
        "https://todoflow-next.teal-quail-5634.chatgpt.site/release.json"
    };
    let tls = hyper_rustls::HttpsConnectorBuilder::new()
        .with_webpki_roots().https_only().enable_http1().build();
    let client = hyper_util::client::legacy::Client::builder(hyper_util::rt::TokioExecutor::new())
        .build::<_,Empty<Bytes>>(tls);
    let req = Request::get(url).header("User-Agent","ToDoFlow-Update")
        .header("Accept","application/json").header("Cache-Control","no-cache")
        .body(Empty::new()).map_err(err)?;
    tokio::time::timeout(Duration::from_secs(8), async move {
        let response = client.request(req).await.map_err(err)?;
        if !response.status().is_success() { return Err("更新源暂不可用".into()); }
        let bytes = Limited::new(response.into_body(), 524288).collect().await.map_err(err)?.to_bytes();
        serde_json::from_slice(&bytes).map_err(err)
    }).await.map_err(|_| "检查更新超时".to_string())?
}
fn launch_url(url: &str) -> Result<()> {
    // Only launch the public login page. No key or account data in the URL.
    #[cfg(target_os = "macos")]
    let launcher = "/usr/bin/open";
    #[cfg(target_os = "windows")]
    let launcher = std::path::PathBuf::from(std::env::var_os("SystemRoot").ok_or("无法定位系统目录")?)
        .join("explorer.exe");
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let launcher = "xdg-open";
    let mut child = std::process::Command::new(launcher)
        .arg(url)
        .spawn()
        .map_err(|_| "无法打开系统浏览器")?;
    std::thread::spawn(move || { let _ = child.wait(); });
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .manage(Pair::default())
        .manage(embedded::Server::default())
        .setup(|app| {
            let dir = if let Some(path) = std::env::var_os("TODOFLOW_NEXT_DATA") {
                PathBuf::from(path)
            } else {
                app.path().app_data_dir()?
            };
            std::fs::create_dir_all(&dir)?;
            let path = dir.join("dev.sqlite");
            setup_db(&path)?;
            if let Ok(saved) = read_pair(&path) {
                if let Ok(mut p) = app.state::<Pair>().0.lock() {
                    *p = saved;
                }
            }
            app.manage(Data(path));
            #[cfg(desktop)]
            if let Some(main) = app.get_webview_window("main") {
                frames::attach(&main);
                let handle = app.handle().clone();
                main.on_window_event(move |event| {
                    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                        let others = handle.webview_windows();
                        if others.len() > 1 {
                            api.prevent_close();
                            if let Some(w) = handle.get_webview_window("main") {
                                let _ = w.hide();
                            }
                        }
                    }
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            snapshot,
            commit,
            setting,
            panel,
            info,
            export_backup,
            register,
            sync_request,
            open_cloud,
            check_release,
            open_release,
            auth_request,
            embedded::start_account_server,
            session
        ])
        .build(tauri::generate_context!())
        .expect("ToDoFlow Next 启动失败");
    app.run(|_app, _event| {
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Reopen { .. } = _event {
            if let Some(w) = _app.get_webview_window("main") {
                let _ = w.show();
                let _ = w.set_focus();
            }
        }
    })
}

const SESSION_KEY: &str = "session_pair";
fn read_pair(path: &PathBuf) -> Result<(String, String)> {
    let db = open(path)?;
    let raw: Option<String> = db
        .query_row("SELECT value FROM settings WHERE key=?1", [SESSION_KEY], |r| {
            r.get(0)
        })
        .optional()
        .map_err(err)?;
    let Some(text) = raw else {
        return Ok((String::new(), String::new()));
    };
    let parsed: (String, String) = serde_json::from_str(&text).unwrap_or_default();
    if parsed.0.is_empty() && parsed.1.is_empty() {
        return Ok((String::new(), String::new()));
    }
    Ok(parsed)
}
fn save_pair(path: &PathBuf, pair: &(String, String)) -> Result<()> {
    let db = open(path)?;
    if pair.0.is_empty() && pair.1.is_empty() {
        db.execute("DELETE FROM settings WHERE key=?1", [SESSION_KEY])
            .map_err(err)?;
    } else {
        let encoded = serde_json::to_string(pair).map_err(err)?;
        db.execute(
            "INSERT OR REPLACE INTO settings VALUES(?1,?2)",
            params![SESSION_KEY, encoded],
        )
        .map_err(err)?;
    }
    Ok(())
}
#[derive(Default)]
struct Pair(std::sync::Mutex<(String, String)>);
#[tauri::command]
fn session(
    app: tauri::AppHandle,
    data: tauri::State<'_, Data>,
    state: tauri::State<'_, Pair>,
    pair: Option<(String, String)>,
) -> Result<(String, String)> {
    let mut p = state.0.lock().map_err(err)?;
    if let Some(next) = pair {
        save_pair(&data.0, &next)?;
        *p = next;
        let _ = app.emit("connection", ());
    }
    Ok(p.clone())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn sqlite_cas_and_recovery() {
        let p = std::env::temp_dir().join(format!(
            "tf-test-{}-{}.sqlite",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        setup_db(&p).unwrap();
        let request = |n, id, items: Value| {
            json!({"op":format!("10000000-0000-4000-8000-{:012}",id),"base":n,"items":items})
                .to_string()
        };
        let a = request(0, 1, json!([]));
        assert_eq!(store(&p, &a), Ok(1));
        assert_eq!(store(&p, &a), Ok(1));
        assert_eq!(store(&p, &request(0, 2, json!([]))), Err("stale".into()));
        assert_eq!(store(&p, &request(1, 2, json!([{"title":"test"}]))), Ok(2));
        assert_eq!(read_snapshot(&p, 2).unwrap(), Value::Null);
        assert_eq!(read_snapshot(&p, 1).unwrap(), json!({"revision":2,"items":[{"title":"test"}]}));
        let backup: String = open(&p)
            .unwrap()
            .query_row("select payload from recovery where id=1", [], |r| r.get(0))
            .unwrap();
        assert_eq!(backup, "[]");
        for i in 2..102 {
            assert_eq!(
                store(&p, &request(i, i + 1, json!([{"title":i}]))),
                Ok(i + 1)
            );
        }
        std::fs::remove_file(p).unwrap();
    }
}

fn node_binary(app: &tauri::AppHandle) -> PathBuf {
    let mut options = vec![];
    if let Ok(home) = app.path().home_dir() {
        options.push(home.join(".local/bin/node"));
    }
    for path in [
        "/opt/homebrew/bin/node",
        "/usr/local/bin/node",
        "/usr/bin/node",
        r"C:\Program Files\nodejs\node.exe",
    ] {
        options.push(PathBuf::from(path))
    }
    options
        .into_iter()
        .find(|p| p.is_file())
        .unwrap_or_else(|| PathBuf::from("node"))
}
#[tauri::command]
async fn register(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    state: tauri::State<'_, Data>,
    client: String,
    add: bool,
) -> Result<()> {
    #[cfg(desktop)]
    {
        if window.label() != "main" || !matches!(client.as_str(), "codex" | "antigravity") {
            return Err("请在主窗口设置".into());
        }
        let script = app
            .path()
            .resource_dir()
            .map_err(err)?
            .join("agent/connect.mjs");
        let node = node_binary(&app);
        let database = state.0.clone();
        return tauri::async_runtime::spawn_blocking(move || {
            let result = std::process::Command::new(node)
                .arg(script)
                .arg(client)
                .arg(if add { "add" } else { "remove" })
                .arg(database)
                .output()
                .map_err(|_| "请安装 Node.js 22.23 或更高版本")?;
            if result.status.success() {
                Ok(())
            } else {
                Err("请核对客户端、Node.js 和同名配置，或复制配置手动连接".to_owned())
            }
        })
        .await
        .map_err(err)?;
    }
    #[cfg(mobile)]
    Err("请使用桌面端".into())
}

#[cfg(test)]
mod transport_tests;

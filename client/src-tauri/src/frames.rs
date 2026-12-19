use crate::{open, Data};
use rusqlite::params;
use std::sync::{
    atomic::{AtomicUsize, Ordering},
    Arc,
};
use tauri::{Manager, PhysicalPosition, PhysicalSize, WebviewWindow, WindowEvent};

// Positions are physical screen pixels. Only restore frames that are still on screen.
pub fn attach(window: &WebviewWindow) {
    let app = window.app_handle().clone();
    let path = app.state::<Data>().0.clone();
    let key = format!("frame-{}", window.label());
    let prior = open(&path)
        .ok()
        .and_then(|db| {
            db.query_row("SELECT value FROM settings WHERE key=?1", [&key], |r| {
                r.get::<_, String>(0)
            })
            .ok()
        })
        .and_then(|text| serde_json::from_str::<(i32, i32, u32, u32)>(&text).ok());
    if let Some((x, y, w, h)) = prior {
        if let Ok(monitors) = window.available_monitors() {
            for m in monitors {
                let a = m.work_area();
                let right = a.position.x + a.size.width as i32;
                let bottom = a.position.y + a.size.height as i32;
                if x >= a.position.x && y >= a.position.y && x < right - 120 && y < bottom - 120 {
                    let w = w.min(a.size.width);
                    let h = h.min(
                        a.size
                            .height
                            .saturating_sub((36. * m.scale_factor()) as u32),
                    );
                    let _ = window.set_size(PhysicalSize::new(w, h));
                    let _ = window.set_position(PhysicalPosition::new(
                        x.min(right - w as i32),
                        y.min(bottom - h as i32),
                    ));
                    break;
                }
            }
        }
    } else if window.label().starts_with("preview-") || window.label().starts_with("pin-") {
        if let Ok(Some(m)) = window.primary_monitor() {
            let a = m.work_area();
            let size = window.outer_size().unwrap_or(a.size);
            let pad = (14. * m.scale_factor()) as i32;
            let x = if window.label() == "preview-ios" {
                a.position.x + pad
            } else {
                a.position.x + (a.size.width.saturating_sub(size.width)) as i32 - pad
            };
            let y = a.position.y + (a.size.height.saturating_sub(size.height) / 2) as i32;
            let _ = window.set_position(PhysicalPosition::new(x, y));
        }
    }
    let generation = Arc::new(AtomicUsize::new(0));
    let label = window.label().to_owned();
    window.on_window_event(move |e| {
        if matches!(e, WindowEvent::Moved(_) | WindowEvent::Resized(_)) {
            let ticket = generation.fetch_add(1, Ordering::Relaxed) + 1;
            let generation = generation.clone();
            let (a, id, p, k) = (app.clone(), label.clone(), path.clone(), key.clone());
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(std::time::Duration::from_millis(280)).await;
                if generation.load(Ordering::Relaxed) != ticket {
                    return;
                }
                if let Some(w) = a.get_webview_window(&id) {
                    if w.is_fullscreen().unwrap_or(false) || w.is_minimized().unwrap_or(false) {
                        return;
                    }
                    if let (Ok(pos), Ok(size), Ok(db)) =
                        (w.outer_position(), w.inner_size(), open(&p))
                    {
                        let _ = db.execute(
                            "INSERT OR REPLACE INTO settings VALUES(?1,?2)",
                            params![
                                k,
                                serde_json::json!([pos.x, pos.y, size.width, size.height])
                                    .to_string()
                            ],
                        );
                    }
                }
            });
        }
    });
}

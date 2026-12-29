// 此刻 与你 · Here With You — native shell.
// Keeps the web view thin: SQLite persistence, save/share, mini window and the macOS menu-bar companion live here.
use std::sync::Mutex;

use rusqlite::OptionalExtension;
use serde::{Deserialize, Serialize};
use tauri::{Manager, State, WebviewWindow};

#[cfg(target_os = "macos")]
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};
use tauri::Emitter;

/// Logical size of the compact companion window (scene 3:2 + one control row).
const MINI_W: f64 = 420.0;
const MINI_H: f64 = 338.0;

/* ───────────────────────────── SQLite store ───────────────────────────── */

struct Store {
    conn: Mutex<rusqlite::Connection>,
}

#[derive(Serialize)]
struct StoredDoc {
    revision: i64,
    /// Full AppState JSON, reassembled from `live` + `settings` + `sessions`.
    payload: String,
}

fn open_store(app: &tauri::AppHandle) -> Result<rusqlite::Connection, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let conn = rusqlite::Connection::open(dir.join("here-with-you.sqlite3")).map_err(|e| e.to_string())?;
    conn.busy_timeout(std::time::Duration::from_secs(5)).ok();
    conn.pragma_update(None, "journal_mode", "WAL").ok();
    conn.pragma_update(None, "synchronous", "NORMAL").ok();
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS settings (
             id INTEGER PRIMARY KEY CHECK (id = 1),
             version INTEGER NOT NULL,
             payload TEXT NOT NULL
         );
         CREATE TABLE IF NOT EXISTS live (
             id INTEGER PRIMARY KEY CHECK (id = 1),
             revision INTEGER NOT NULL,
             payload TEXT NOT NULL
         );
         CREATE TABLE IF NOT EXISTS sessions (
             id TEXT PRIMARY KEY,
             startedAt INTEGER NOT NULL,
             endedAt INTEGER NOT NULL,
             localDate TEXT NOT NULL,
             phase TEXT NOT NULL,
             status TEXT NOT NULL,
             actualMs INTEGER NOT NULL,
             payload TEXT NOT NULL
         );",
    )
    .map_err(|e| e.to_string())?;
    Ok(conn)
}

#[tauri::command]
fn store_load(store: State<Store>) -> Result<Option<StoredDoc>, String> {
    let conn = store.conn.lock().map_err(|_| "store lock poisoned".to_string())?;
    let live: Option<(i64, String)> = conn
        .query_row("SELECT revision, payload FROM live WHERE id = 1", [], |row| Ok((row.get(0)?, row.get(1)?)))
        .optional()
        .map_err(|e| e.to_string())?;
    let Some((revision, live_payload)) = live else { return Ok(None) };

    let settings: Option<(i64, String)> = conn
        .query_row("SELECT version, payload FROM settings WHERE id = 1", [], |row| Ok((row.get(0)?, row.get(1)?)))
        .optional()
        .map_err(|e| e.to_string())?;

    let mut stmt = conn
        .prepare("SELECT payload FROM sessions ORDER BY endedAt ASC, id ASC")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|e| e.to_string())?;
    let mut records = Vec::new();
    for row in rows {
        let raw = row.map_err(|e| e.to_string())?;
        records.push(serde_json::from_str::<serde_json::Value>(&raw).map_err(|e| e.to_string())?);
    }

    let mut doc: serde_json::Value = serde_json::from_str(&live_payload).map_err(|e| e.to_string())?;
    let obj = doc.as_object_mut().ok_or("stored live payload is not an object")?;
    if let Some((version, payload)) = settings {
        let value: serde_json::Value = serde_json::from_str(&payload).map_err(|e| e.to_string())?;
        obj.insert("settings".into(), value);
        obj.insert("version".into(), serde_json::Value::from(version));
    }
    obj.insert("records".into(), serde_json::Value::Array(records));
    Ok(Some(StoredDoc { revision, payload: doc.to_string() }))
}

fn int_field(row: &serde_json::Value, name: &str) -> Result<i64, String> {
    row.get(name)
        .and_then(|v| v.as_i64())
        .ok_or_else(|| format!("record.{name} must be an integer"))
}

fn str_field<'a>(row: &'a serde_json::Value, name: &str) -> Result<&'a str, String> {
    row.get(name)
        .and_then(|v| v.as_str())
        .ok_or_else(|| format!("record.{name} must be a string"))
}

/// Compare-and-swap the whole document. Records are append-only and mirrored into `sessions`;
/// settings and the live document are written in the same transaction, so a failed write keeps the old state.
#[tauri::command]
fn store_save(store: State<Store>, revision: i64, payload: String) -> Result<i64, String> {
    let mut doc: serde_json::Value = serde_json::from_str(&payload).map_err(|e| format!("invalid payload: {e}"))?;
    let obj = doc.as_object_mut().ok_or("payload must be an object")?;
    let records = match obj.remove("records") {
        Some(serde_json::Value::Array(rows)) => rows,
        _ => return Err("payload.records must be an array".into()),
    };
    let settings = obj.remove("settings").ok_or("payload.settings is missing")?;
    if !settings.is_object() {
        return Err("payload.settings must be an object".into());
    }
    let version = obj.get("version").and_then(|v| v.as_i64()).unwrap_or(2);

    let mut conn = store.conn.lock().map_err(|_| "store lock poisoned".to_string())?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let current: Option<i64> = tx
        .query_row("SELECT revision FROM live WHERE id = 1", [], |r| r.get(0))
        .optional()
        .map_err(|e| e.to_string())?;
    let current = current.unwrap_or(0);
    if current != revision {
        return Err(format!("conflict: local revision {current} does not match {revision}"));
    }
    let next = revision + 1;
    let live_payload = serde_json::Value::Object(obj.clone()).to_string();

    tx.execute(
        "INSERT INTO live (id, revision, payload) VALUES (1, ?1, ?2)
         ON CONFLICT(id) DO UPDATE SET revision = excluded.revision, payload = excluded.payload",
        rusqlite::params![next, live_payload],
    )
    .map_err(|e| e.to_string())?;
    tx.execute(
        "INSERT INTO settings (id, version, payload) VALUES (1, ?1, ?2)
         ON CONFLICT(id) DO UPDATE SET version = excluded.version, payload = excluded.payload",
        rusqlite::params![version, settings.to_string()],
    )
    .map_err(|e| e.to_string())?;
    tx.execute("DELETE FROM sessions", []).map_err(|e| e.to_string())?;
    {
        let mut insert = tx
            .prepare(
                "INSERT INTO sessions (id, startedAt, endedAt, localDate, phase, status, actualMs, payload)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            )
            .map_err(|e| e.to_string())?;
        for row in &records {
            insert
                .execute(rusqlite::params![
                    str_field(row, "id")?,
                    int_field(row, "startedAt")?,
                    int_field(row, "endedAt")?,
                    str_field(row, "localDate")?,
                    str_field(row, "phase")?,
                    str_field(row, "status")?,
                    int_field(row, "actualMs")?,
                    row.to_string(),
                ])
                .map_err(|e| e.to_string())?;
        }
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(next)
}

/* ───────────────────────────── files & platform ───────────────────────────── */

#[tauri::command]
fn platform_info() -> &'static str {
    std::env::consts::OS
}

/// Desktop "另存为": the dialog plugin picks the path and grants it; this writes the UTF-8 text verbatim.
#[tauri::command]
fn write_text_file(path: String, content: String) -> Result<(), String> {
    let target = std::path::PathBuf::from(&path);
    if !target.is_absolute() {
        return Err("path must be absolute".into());
    }
    std::fs::write(&target, content.as_bytes()).map_err(|e| e.to_string())
}

#[cfg(target_os = "android")]
#[derive(Serialize)]
struct ShareArgs<'a> {
    filename: &'a str,
    content: &'a str,
}

/// Mobile export: hand a text/plain file to the system share sheet (Kotlin `SharePlugin`).
#[tauri::command]
fn share_text(app: tauri::AppHandle, filename: String, content: String) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        let state = app.state::<AndroidShare>();
        let guard = state.0.lock().map_err(|_| "share lock poisoned".to_string())?;
        let handle = guard.as_ref().ok_or_else(|| "share plugin is not registered".to_string())?;
        handle
            .run_mobile_plugin::<()>("shareText", ShareArgs { filename: &filename, content: &content })
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, filename, content);
        Err("share_text is only available on Android".into())
    }
}

/* ───────────────────────────── mini window ───────────────────────────── */

/// `Some(bounds)` means the window is currently in mini mode and `bounds` are the normal-window bounds to return to.
/// Normal bounds are also mirrored to `window.json` so the next launch (even after quitting in mini) opens at full size.
#[cfg(desktop)]
#[derive(Default)]
struct WindowMemory(Mutex<Option<SavedBounds>>);

#[cfg(desktop)]
#[derive(Clone, Copy, Serialize, Deserialize)]
struct SavedBounds {
    width: f64,
    height: f64,
    x: i32,
    y: i32,
}

#[cfg(desktop)]
fn bounds_file<R: tauri::Runtime>(app: &tauri::AppHandle<R>) -> Option<std::path::PathBuf> {
    app.path().app_data_dir().ok().map(|d| d.join("window.json"))
}

#[cfg(desktop)]
fn capture_bounds<R: tauri::Runtime>(window: &WebviewWindow<R>) -> Option<SavedBounds> {
    let scale = window.scale_factor().ok()?;
    let inner = window.inner_size().ok()?.to_logical::<f64>(scale);
    let pos = window.outer_position().ok()?;
    Some(SavedBounds { width: inner.width, height: inner.height, x: pos.x, y: pos.y })
}

#[cfg(desktop)]
fn save_normal_bounds<R: tauri::Runtime>(window: &WebviewWindow<R>, bounds: SavedBounds) {
    if let Some(path) = bounds_file(window.app_handle()) {
        if let Some(dir) = path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        if let Ok(json) = serde_json::to_string(&bounds) {
            let _ = std::fs::write(path, json);
        }
    }
}

#[cfg(desktop)]
fn apply_mini<R: tauri::Runtime>(window: &WebviewWindow<R>, mem: &WindowMemory, mini: bool) -> Result<(), String> {
    if mini {
        // Already compact: the Rust restore path (tray "显示书桌") may race with the web view's own call.
        if mem.0.lock().map(|g| g.is_some()).unwrap_or(false) {
            return Ok(());
        }
        if window.is_fullscreen().unwrap_or(false) {
            let _ = window.set_fullscreen(false);
        }
        let Some(bounds) = capture_bounds(window) else { return Err("cannot read window bounds".into()) };
        if let Ok(mut guard) = mem.0.lock() {
            *guard = Some(bounds);
        }
        save_normal_bounds(window, bounds);
        window.set_resizable(false).map_err(|e| e.to_string())?;
        window.set_size(tauri::LogicalSize::new(MINI_W, MINI_H)).map_err(|e| e.to_string())?;
    } else {
        // Not compact (for example after the tray already restored the window): nothing to undo.
        let Some(b) = mem.0.lock().ok().and_then(|mut g| g.take()) else { return Ok(()) };
        window.set_resizable(true).map_err(|e| e.to_string())?;
        let _ = window.set_always_on_top(false);
        window.set_size(tauri::LogicalSize::new(b.width, b.height)).map_err(|e| e.to_string())?;
        let _ = window.set_position(tauri::PhysicalPosition::new(b.x, b.y));
    }
    Ok(())
}

#[cfg(desktop)]
#[tauri::command]
fn set_mini(window: WebviewWindow, mem: State<WindowMemory>, mini: bool) -> Result<(), String> {
    apply_mini(&window, &mem, mini)
}

#[cfg(desktop)]
#[tauri::command]
fn set_pinned(window: WebviewWindow, pinned: bool) -> Result<(), String> {
    window.set_always_on_top(pinned).map_err(|e| e.to_string())
}

// Phones have no companion window; the bridge never calls these, they only keep the handler table uniform.
#[cfg(mobile)]
#[tauri::command]
fn set_mini(_mini: bool) -> Result<(), String> {
    Ok(())
}

#[cfg(mobile)]
#[tauri::command]
fn set_pinned(_pinned: bool) -> Result<(), String> {
    Ok(())
}

/// Persist the current bounds unless the window is in mini mode (mini bounds must never overwrite the normal ones).
#[cfg(desktop)]
fn remember_window<R: tauri::Runtime>(window: &WebviewWindow<R>) {
    let compact = window
        .app_handle()
        .try_state::<WindowMemory>()
        .and_then(|mem| mem.0.lock().ok().map(|g| g.is_some()))
        .unwrap_or(false);
    if compact {
        return;
    }
    if let Some(b) = capture_bounds(window) {
        if b.width >= 360.0 && b.height >= 480.0 {
            save_normal_bounds(window, b);
        }
    }
}

/* ───────────────────────────── macOS tray ───────────────────────────── */

#[cfg(target_os = "macos")]
fn restore_desk<R: tauri::Runtime>(app: &tauri::AppHandle<R>) {
    if let Some(window) = app.get_webview_window("main") {
        if let Some(mem) = app.try_state::<WindowMemory>() {
            let _ = apply_mini(&window, &mem, false);
        }
        let _ = window.show();
        let _ = window.set_focus();
    }
    let _ = app.emit("tray://command", "show");
}

#[cfg(target_os = "macos")]
fn open_mini<R: tauri::Runtime>(app: &tauri::AppHandle<R>) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.set_focus();
    }
    let _ = app.emit("tray://command", "mini");
}

#[cfg(target_os = "macos")]
fn build_tray(app: &tauri::AppHandle) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "show", "显示书桌", true, None::<&str>)?;
    let mini = MenuItem::with_id(app, "mini", "小窗陪伴", true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "退出 此刻 与你", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show, &mini, &separator, &quit])?;
    let icon = tauri::image::Image::from_bytes(include_bytes!("../icons/tray.png"))?;
    TrayIconBuilder::with_id("here-with-you")
        .icon_templated(icon)
        .tooltip("此刻 与你")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => restore_desk(app),
            "mini" => open_mini(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                restore_desk(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

/* ───────────────────────────── Android share plugin ───────────────────────────── */

#[cfg(target_os = "android")]
struct AndroidShare(Mutex<Option<tauri::plugin::PluginHandle<tauri::Wry>>>);

fn share_plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri::plugin::Builder::<tauri::Wry, ()>::new("share")
        .setup(|_app, api| {
            #[cfg(target_os = "android")]
            {
                let handle = api
                    .register_android_plugin("com.luanshuigo.herewithyou", "SharePlugin")
                    .map_err(|e| format!("register SharePlugin: {e}"))?;
                _app.manage(AndroidShare(Mutex::new(Some(handle))));
            }
            #[cfg(not(target_os = "android"))]
            let _ = api;
            Ok(())
        })
        .build()
}

/* ───────────────────────────── entry ───────────────────────────── */

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(share_plugin());

    let app = builder
        .setup(|app| {
            #[cfg(desktop)]
            {
                app.manage(WindowMemory::default());
                if let Some(window) = app.get_webview_window("main") {
                    let saved = bounds_file(app.handle())
                        .and_then(|path| std::fs::read_to_string(path).ok())
                        .and_then(|raw| serde_json::from_str::<SavedBounds>(&raw).ok());
                    if let Some(b) = saved {
                        if b.width >= 360.0 && b.height >= 480.0 {
                            let _ = window.set_size(tauri::LogicalSize::new(b.width, b.height));
                            let on_screen = window
                                .available_monitors()
                                .map(|ms| {
                                    ms.iter().any(|m| {
                                        let (p, s) = (m.position(), m.size());
                                        b.x + 80 > p.x && b.x < p.x + s.width as i32 - 80 && b.y >= p.y - 40 && b.y < p.y + s.height as i32 - 40
                                    })
                                })
                                .unwrap_or(false);
                            if on_screen {
                                let _ = window.set_position(tauri::PhysicalPosition::new(b.x, b.y));
                            }
                        }
                    }
                }
            }
            let conn = open_store(app.handle())?;
            app.manage(Store { conn: Mutex::new(conn) });
            #[cfg(target_os = "macos")]
            build_tray(app.handle())?;
            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing the window keeps the menu-bar companion alive; Cmd+Q or the tray menu quits.
            #[cfg(target_os = "macos")]
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                #[cfg(desktop)]
                if let Some(win) = window.app_handle().get_webview_window("main") {
                    remember_window(&win);
                }
                let _ = window.hide();
            }
            #[cfg(not(target_os = "macos"))]
            let _ = (window, event);
        })
        .invoke_handler(tauri::generate_handler![
            store_load,
            store_save,
            platform_info,
            write_text_file,
            share_text,
            set_mini,
            set_pinned
        ])
        .build(tauri::generate_context!())
        .expect("error while building 此刻 与你");

    app.run(|_app_handle, _event| {
        // Remember the normal window bounds on quit (unless the window is compact: then window.json already holds them).
        #[cfg(desktop)]
        if let tauri::RunEvent::ExitRequested { .. } = _event {
            if let Some(win) = _app_handle.get_webview_window("main") {
                remember_window(&win);
            }
        }
        // Clicking the Dock icon after the window was hidden brings the desk back.
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Reopen { has_visible_windows, .. } = _event {
            if !has_visible_windows {
                restore_desk(_app_handle);
            }
        }
    });
}

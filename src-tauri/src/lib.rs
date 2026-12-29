//! FrontPOS Lite — ядро на Rust: хранение данных, резервные копии, печать.
//! Автор: zyrvane. Сделано с помощью Claude AI.

mod printer;
mod storage;
mod text;

use serde::Deserialize;
use std::sync::Mutex;
use tauri::{Manager, State};
use tauri_plugin_dialog::{DialogExt, FilePath};
use tauri_plugin_opener::OpenerExt;

pub struct AppState {
    store: Mutex<storage::Store>,
}

type Res<T> = Result<T, String>;

#[tauri::command]
fn db_load(st: State<AppState>) -> Res<serde_json::Value> {
    st.store.lock().map_err(|e| e.to_string())?.load()
}

#[tauri::command]
fn db_save(st: State<AppState>, part: String, json: String) -> Res<()> {
    st.store.lock().map_err(|e| e.to_string())?.save(&part, &json)
}

#[tauri::command]
fn db_wipe(st: State<AppState>) -> Res<()> {
    st.store.lock().map_err(|e| e.to_string())?.wipe()
}

#[tauri::command]
fn data_dir(st: State<AppState>) -> Res<String> {
    Ok(st.store.lock().map_err(|e| e.to_string())?.dir.display().to_string())
}

#[tauri::command]
fn open_data_dir(app: tauri::AppHandle, st: State<AppState>) -> Res<()> {
    let dir = st.store.lock().map_err(|e| e.to_string())?.dir.clone();
    app.opener().open_path(dir.display().to_string(), None::<&str>).map_err(|e| e.to_string())
}

#[tauri::command]
fn backup_now(st: State<AppState>) -> Res<String> {
    st.store.lock().map_err(|e| e.to_string())?.backup(true).map(|p| p.display().to_string())
}

#[tauri::command]
fn list_printers() -> Res<Vec<String>> {
    printer::list()
}

#[tauri::command]
async fn print_raw(printer: String, bytes: Vec<u8>) -> Res<()> {
    tauri::async_runtime::spawn_blocking(move || printer::raw(&printer, &bytes))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn print_net(host: String, port: u16, bytes: Vec<u8>) -> Res<()> {
    tauri::async_runtime::spawn_blocking(move || printer::net(&host, port, &bytes))
        .await
        .map_err(|e| e.to_string())?
}

#[derive(Deserialize)]
struct Filter {
    name: String,
    extensions: Vec<String>,
}

fn with_filters<R: tauri::Runtime>(
    mut d: tauri_plugin_dialog::FileDialogBuilder<R>,
    filters: &[Filter],
) -> tauri_plugin_dialog::FileDialogBuilder<R> {
    for f in filters {
        let ext: Vec<&str> = f.extensions.iter().map(|s| s.as_str()).collect();
        d = d.add_filter(&f.name, &ext);
    }
    d
}

fn to_path(p: FilePath) -> Res<std::path::PathBuf> {
    p.into_path().map_err(|e| e.to_string())
}

#[tauri::command]
async fn open_text(app: tauri::AppHandle, filters: Vec<Filter>) -> Res<Option<serde_json::Value>> {
    let picked = with_filters(app.dialog().file(), &filters).blocking_pick_file();
    let Some(fp) = picked else { return Ok(None) };
    let path = to_path(fp)?;
    let bytes = std::fs::read(&path).map_err(|e| format!("Не удалось прочитать файл: {e}"))?;
    let name = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    Ok(Some(serde_json::json!({ "name": name, "text": text::decode(&bytes) })))
}

#[tauri::command]
async fn save_text(app: tauri::AppHandle, name: String, text: String, filters: Vec<Filter>) -> Res<bool> {
    let picked = with_filters(app.dialog().file(), &filters)
        .set_file_name(&name)
        .blocking_save_file();
    let Some(fp) = picked else { return Ok(false) };
    let path = to_path(fp)?;
    storage::atomic_write(&path, text.as_bytes()).map_err(|e| format!("Не удалось сохранить файл: {e}"))?;
    Ok(true)
}

#[tauri::command]
fn open_url(app: tauri::AppHandle, url: String) -> Res<()> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("Недопустимый адрес".into());
    }
    app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
}

#[tauri::command]
fn app_exit(app: tauri::AppHandle) {
    app.exit(0);
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let store = storage::Store::open().map_err(|e| -> Box<dyn std::error::Error> { e.into() })?;
            if let Err(e) = store.backup(false) {
                eprintln!("резервная копия: {e}");
            }
            app.manage(AppState { store: Mutex::new(store) });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            db_load, db_save, db_wipe, data_dir, open_data_dir, backup_now,
            list_printers, print_raw, print_net, open_text, save_text, open_url, app_exit
        ])
        .run(tauri::generate_context!())
        .expect("не удалось запустить FrontPOS Lite");
}

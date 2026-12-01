use std::fs;
use std::path::Path;
use std::time::Duration;

use base64::Engine as _;
use serde::Serialize;
use tauri::Manager;

mod cache;
mod textpack;
mod util;
mod watcher;

use watcher::Watchers;

#[derive(Serialize)]
struct DirEntry {
    name: String,
    path: String,
    dir: bool,
}

#[tauri::command]
fn list_dir(path: String) -> Result<Vec<DirEntry>, String> {
    let mut out = Vec::new();
    let rd = fs::read_dir(&path).map_err(|e| format!("读取目录失败：{}", e))?;
    for entry in rd {
        let entry = match entry {
            Ok(e) => e,
            Err(_) => continue,
        };
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        let is_dir = entry.file_type().map(|t| t.is_dir()).unwrap_or(false);
        out.push(DirEntry {
            name,
            path: entry.path().to_string_lossy().to_string(),
            dir: is_dir,
        });
    }
    out.sort_by(|a, b| match (a.dir, b.dir) {
        (true, false) => std::cmp::Ordering::Less,
        (false, true) => std::cmp::Ordering::Greater,
        _ => a.name.to_lowercase().cmp(&b.name.to_lowercase()),
    });
    Ok(out)
}

#[tauri::command]
fn read_document(app: tauri::AppHandle, path: String) -> Result<textpack::OpenedDoc, String> {
    textpack::read_document(&app, &path)
}

#[tauri::command]
fn save_text(app: tauri::AppHandle, path: String, content: String) -> Result<(), String> {
    watcher::suppress(&app, &path);
    util::atomic_write(Path::new(&path), content.as_bytes())
        .map_err(|e| format!("保存失败：{}", e))
}

#[tauri::command]
async fn pack_textpack(
    app: tauri::AppHandle,
    path: String,
    markdown: String,
    items: Vec<textpack::PackItem>,
) -> Result<textpack::PackSummary, String> {
    let handle = app.clone();
    watcher::suppress(&app, &path);
    tauri::async_runtime::spawn_blocking(move || textpack::pack(&handle, &path, &markdown, &items))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn import_image(app: tauri::AppHandle, path: String) -> Result<cache::CacheEntry, String> {
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || import_image_blocking(&handle, &path))
        .await
        .map_err(|e| e.to_string())?
}

fn import_image_blocking(app: &tauri::AppHandle, path: &str) -> Result<cache::CacheEntry, String> {
    let ext = util::lower_ext(path);
    let bytes = fs::read(path).map_err(|e| format!("读取图片失败：{}", e))?;
    if ext == "svg" || util::is_displayable_image(&ext) {
        return cache::store_bytes(app, &bytes, &ext);
    }
    match image::open(path) {
        Ok(img) => store_as_png(app, &img),
        Err(e) => Err(format!(
            "不支持的图片格式（{}），请先手工转换为 png",
            e
        )),
    }
}

/// 普通附件（pdf / zip / 任意文件）同样进全局缓存，正文里用 tp-attach://uuid/文件名 引用
#[tauri::command]
async fn import_attachment(
    app: tauri::AppHandle,
    path: String,
) -> Result<cache::CacheEntry, String> {
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let bytes = fs::read(&path).map_err(|e| format!("读取附件失败：{}", e))?;
        let ext = util::lower_ext(&path);
        cache::store_bytes(&handle, &bytes, &ext)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn store_image_base64(
    app: tauri::AppHandle,
    data: String,
    ext: String,
) -> Result<cache::CacheEntry, String> {
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(&data)
            .map_err(|e| format!("图片数据解析失败：{}", e))?;
        let ext = ext.to_lowercase();
        if util::is_displayable_image(&ext) {
            return cache::store_bytes(&handle, &bytes, &ext);
        }
        match image::load_from_memory(&bytes) {
            Ok(img) => store_as_png(&handle, &img),
            Err(_) => cache::store_bytes(&handle, &bytes, "bin"),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

fn store_as_png(app: &tauri::AppHandle, img: &image::DynamicImage) -> Result<cache::CacheEntry, String> {
    let mut buf = std::io::Cursor::new(Vec::new());
    img.write_to(&mut buf, image::ImageFormat::Png)
        .map_err(|e| format!("转换为 png 失败：{}", e))?;
    cache::store_bytes(app, &buf.into_inner(), "png")
}

#[tauri::command]
async fn fetch_remote_image(
    app: tauri::AppHandle,
    url: String,
) -> Result<cache::CacheEntry, String> {
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || fetch_remote_blocking(&handle, &url))
        .await
        .map_err(|e| e.to_string())?
}

fn fetch_remote_blocking(app: &tauri::AppHandle, url: &str) -> Result<cache::CacheEntry, String> {
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return Err("只支持 http/https 图片".to_string());
    }
    let client = reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(25))
        .user_agent(
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 hangboMD/0.1".to_string(),
        )
        .build()
        .map_err(|e| e.to_string())?;

    let resp = client
        .get(url)
        .send()
        .map_err(|e| format!("下载失败：{}", e))?;
    if !resp.status().is_success() {
        return Err(format!("HTTP {}", resp.status()));
    }
    if let Some(len) = resp.content_length() {
        if len > 32 * 1024 * 1024 {
            return Err("图片超过 32MB，已跳过".to_string());
        }
    }
    let content_type = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();
    let bytes = resp.bytes().map_err(|e| e.to_string())?.to_vec();
    if bytes.len() > 32 * 1024 * 1024 {
        return Err("图片超过 32MB，已跳过".to_string());
    }

    let mut ext = util::ext_from_url(url);
    if content_type.contains("svg") {
        ext = "svg".to_string();
    } else if let Some(sub) = content_type.strip_prefix("image/") {
        let sub = sub.split(';').next().unwrap_or("").trim();
        let mapped = match sub {
            "jpeg" | "jpg" => "jpg",
            "x-icon" | "vnd.microsoft.icon" => "ico",
            other => other,
        };
        if !mapped.is_empty() && mapped.len() <= 5 {
            ext = mapped.to_string();
        }
    }
    if ext == "svg" {
        return cache::store_bytes(app, &bytes, "svg");
    }
    if util::is_displayable_image(&ext) {
        return cache::store_bytes(app, &bytes, &ext);
    }
    match image::load_from_memory(&bytes) {
        Ok(img) => store_as_png(app, &img),
        Err(_) => {
            // 拿不到可识别格式就按原始字节存，标记为 bin，交由前端显示失败
            cache::store_bytes(app, &bytes, &ext)
        }
    }
}

#[tauri::command]
fn cache_read(app: tauri::AppHandle, name: String) -> Result<cache::CacheData, String> {
    cache::read_base64(&app, &name)
}

#[tauri::command]
fn cache_list(app: tauri::AppHandle) -> Result<Vec<cache::CacheItem>, String> {
    cache::list(&app)
}

#[tauri::command]
fn publish_doc_refs(
    app: tauri::AppHandle,
    doc: String,
    names: Vec<String>,
) -> Result<(), String> {
    cache::publish_refs(&app, &doc, names)
}

#[tauri::command]
async fn cache_clean_orphans(app: tauri::AppHandle) -> Result<cache::CleanResult, String> {
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || cache::clean_orphans(&handle))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
fn cache_export(app: tauri::AppHandle, name: String, target: String) -> Result<(), String> {
    cache::export(&app, &name, &target)
}

#[tauri::command]
fn watch_file(app: tauri::AppHandle, path: String) -> Result<(), String> {
    watcher::watch(&app, &path)
}

#[tauri::command]
fn unwatch_file(app: tauri::AppHandle, path: String) -> Result<(), String> {
    watcher::unwatch(&app, &path)
}

#[tauri::command]
fn cache_path(app: tauri::AppHandle, name: String) -> Result<String, String> {
    cache::path_of(&app, &name)
}

#[tauri::command]
fn app_data_dir(app: tauri::AppHandle) -> Result<String, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).ok();
    Ok(dir.to_string_lossy().to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Watchers::default())
        .setup(|app| {
            if let Ok(dir) = app.path().app_data_dir() {
                let _ = std::fs::create_dir_all(dir.join("cache"));
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list_dir,
            read_document,
            save_text,
            pack_textpack,
            import_image,
            store_image_base64,
            fetch_remote_image,
            cache_read,
            cache_list,
            publish_doc_refs,
            cache_clean_orphans,
            cache_export,
            watch_file,
            unwatch_file,
            app_data_dir,
            cache_path,
            import_attachment
        ])
        .run(tauri::generate_context!())
        .expect("error while running hangboMD");
}

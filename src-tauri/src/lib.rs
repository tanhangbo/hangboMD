use std::fs;
use std::path::Path;
use std::time::Duration;

use base64::Engine as _;
use serde::Serialize;
use tauri::Emitter;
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

/// 把"没权限"这类错误打上统一前缀，前端据此弹授权引导而不是普通报错。
/// macOS 上未经用户授权的目录，read_dir 会直接返回 EPERM/EACCES，
/// 系统不会自己弹权限框，必须由前端引导用户走一次系统选择面板。
fn tag_permission(msg: String) -> String {
    let low = msg.to_lowercase();
    if low.contains("operation not permitted")
        || low.contains("permission denied")
        || low.contains("os error 1")
        || low.contains("os error 13")
        || low.contains("拒绝访问")
        || low.contains("权限")
    {
        format!("PERMISSION_DENIED|{}", msg)
    } else {
        msg
    }
}

#[tauri::command]
fn list_dir(path: String) -> Result<Vec<DirEntry>, String> {
    let mut out = Vec::new();
    let rd = fs::read_dir(&path)
        .map_err(|e| tag_permission(format!("读取目录失败：{}", e)))?;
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
    textpack::read_document(&app, &path).map_err(tag_permission)
}

/// macOS：把用户送到「隐私与安全性 → 文件与文件夹」页面。
/// 其他平台直接返回，前端不展示该入口。
#[tauri::command]
fn open_privacy_settings() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg("x-apple.systempreferences:com.apple.preference.security?Privacy_FilesAndFolders")
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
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

/// 本地图片：文档里写 `![](images/a.png)` / `![](C:\Pictures\a.png)` / `file:///…` 时，
/// 按文档所在目录解析成绝对路径读成 base64，前端转 blob URL 显示。
#[derive(serde::Serialize)]
pub struct LocalImage {
    pub src: String,
    pub path: String,
    pub mime: String,
    pub data: String,
    pub error: String,
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).unwrap_or("");
            if let Ok(value) = u8::from_str_radix(hex, 16) {
                out.push(value);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

fn looks_absolute(path: &str) -> bool {
    if path.starts_with('/') {
        return true;
    }
    let chars: Vec<char> = path.chars().take(3).collect();
    chars.len() >= 2 && chars[1] == ':' && chars[0].is_ascii_alphabetic()
}

fn resolve_local_path(doc_path: &str, src: &str) -> Result<std::path::PathBuf, String> {
    let mut raw = src.trim().to_string();
    if let Some(rest) = raw.strip_prefix("file://") {
        raw = rest.to_string();
    }
    let decoded = percent_decode(&raw.replace('\\', "/"));
    let cleaned = if decoded.starts_with('/') && looks_absolute(decoded.trim_start_matches('/')) {
        decoded.trim_start_matches('/').to_string()
    } else {
        decoded
    };
    if looks_absolute(&cleaned) {
        return Ok(std::path::PathBuf::from(cleaned));
    }
    if doc_path.is_empty() {
        return Err("文档还没保存，无法解析相对路径".to_string());
    }
    // 统一分隔符：Windows 上两种都认，跨平台也省得 parent() 拿到空串
    let doc_path = doc_path.replace('\\', "/");
    let base = std::path::Path::new(&doc_path)
        .parent()
        .ok_or_else(|| "文档目录不存在".to_string())?;
    Ok(base.join(cleaned))
}

#[tauri::command]
async fn load_local_images(
    doc_path: String,
    srcs: Vec<String>,
) -> Vec<LocalImage> {
    tauri::async_runtime::spawn_blocking(move || {
        srcs.into_iter()
            .map(|src| {
                let mut out = LocalImage {
                    src: src.clone(),
                    path: String::new(),
                    mime: String::new(),
                    data: String::new(),
                    error: String::new(),
                };
                let path = match resolve_local_path(&doc_path, &src) {
                    Ok(p) => p,
                    Err(e) => {
                        out.error = e;
                        return out;
                    }
                };
                out.path = path.to_string_lossy().to_string();
                let meta = match std::fs::metadata(&path) {
                    Ok(m) => m,
                    Err(e) => {
                        // metadata 也会因 TCC 未授权而失败，别一律当成"不存在"
                        out.error = tag_permission(format!("读取失败：{}（{}）", out.path, e));
                        return out;
                    }
                };
                if meta.len() > 64 * 1024 * 1024 {
                    out.error = "图片大于 64MB，未加载".to_string();
                    return out;
                }
                let bytes = match std::fs::read(&path) {
                    Ok(b) => b,
                    Err(e) => {
                        out.error = tag_permission(format!("读取失败：{}", e));
                        return out;
                    }
                };
                let ext = util::lower_ext(&out.path);
                out.mime = cache::mime_for(&ext).to_string();
                out.data = base64::engine::general_purpose::STANDARD.encode(&bytes);
                out
            })
            .collect()
    })
    .await
    .unwrap_or_default()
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

/// 同一个外链 URL 只下载一次：缓存目录里记一份 url -> 缓存文件名 的映射
fn remote_map_file(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
    cache::root(app).ok().map(|dir| dir.join("remote-map.json"))
}

fn load_remote_map(app: &tauri::AppHandle) -> std::collections::HashMap<String, String> {
    let Some(path) = remote_map_file(app) else {
        return Default::default();
    };
    let Ok(text) = fs::read_to_string(&path) else {
        return Default::default();
    };
    serde_json::from_str(&text).unwrap_or_default()
}

fn remember_remote(app: &tauri::AppHandle, url: &str, name: &str) {
    let Some(path) = remote_map_file(app) else { return };
    let mut map = load_remote_map(app);
    map.insert(url.to_string(), name.to_string());
    if let Ok(text) = serde_json::to_string(&map) {
        let _ = fs::write(path, text);
    }
}

/// 从 url 里取 origin，作为 Referer 发给图床（不少防盗链只校验站点）
fn origin_of(url: &str) -> String {
    let Some(pos) = url.find("://") else {
        return String::new();
    };
    let rest = &url[pos + 3..];
    let end = rest
        .find(['/', '?', '#'])
        .unwrap_or(rest.len());
    format!("{}{}", &url[..pos + 3], &rest[..end])
}

fn fetch_remote_blocking(app: &tauri::AppHandle, url: &str) -> Result<cache::CacheEntry, String> {
    let url = if url.starts_with("//") {
        format!("https:{}", url)
    } else {
        url.to_string()
    };
    let url = url.as_str();
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return Err("只支持 http/https 图片".to_string());
    }

    // 之前下载过就直接复用，避免同一张图反复占缓存
    if let Some(name) = load_remote_map(app).get(url) {
        if let Ok(file) = cache::file_for(app, name) {
            if let Ok(meta) = fs::metadata(&file) {
                return Ok(cache::CacheEntry {
                    name: name.clone(),
                    ext: util::lower_ext(name),
                    size: meta.len(),
                });
            }
        }
    }

    let origin = origin_of(url);
    let mut headers = reqwest::header::HeaderMap::new();
    if let Ok(value) = reqwest::header::HeaderValue::from_str(
        "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
    ) {
        headers.insert(reqwest::header::ACCEPT, value);
    }
    if !origin.is_empty() {
        if let Ok(value) = reqwest::header::HeaderValue::from_str(&format!("{}/", origin)) {
            headers.insert(reqwest::header::REFERER, value);
        }
    }

    let client = reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(25))
        .user_agent(
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
                .to_string(),
        )
        .default_headers(headers)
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
    // 按真实字节再校一遍：图床常把 webp/png 挂在 .jpg 上，也可能返回 HTML 错误页
    let sniffed = image::guess_format(&bytes)
        .ok()
        .map(|f| match f {
            image::ImageFormat::Png => "png",
            image::ImageFormat::Jpeg => "jpg",
            image::ImageFormat::Gif => "gif",
            image::ImageFormat::WebP => "webp",
            image::ImageFormat::Bmp => "bmp",
            image::ImageFormat::Ico => "ico",
            image::ImageFormat::Tiff => "tiff",
            _ => "",
        })
        .unwrap_or("");
    if !sniffed.is_empty() {
        ext = sniffed.to_string();
    }

    let entry = if ext == "svg" && bytes.starts_with(b"<") {
        cache::store_bytes(app, &bytes, "svg")?
    } else if util::is_displayable_image(&ext) && image::guess_format(&bytes).is_ok() {
        cache::store_bytes(app, &bytes, &ext)?
    } else if content_type.starts_with("image/") {
        cache::store_bytes(app, &bytes, &ext)?
    } else {
        return Err(format!(
            "返回的不是图片（Content-Type: {}），多半是防盗链或 404 页面",
            if content_type.is_empty() { "未知" } else { &content_type }
        ));
    };

    remember_remote(app, url, &entry.name);
    Ok(entry)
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
/// 从命令行里挑出可以打开的文件（Windows 双击 .md / .textpack 就是走 argv）
fn collect_openable<I: IntoIterator<Item = String>>(args: I) -> Vec<String> {
    args.into_iter()
        .filter(|arg| !arg.starts_with('-'))
        .filter(|arg| {
            let lower = arg.to_lowercase();
            lower.ends_with(".md") || lower.ends_with(".markdown") || lower.ends_with(".textpack")
        })
        .filter(|arg| std::path::Path::new(arg).is_file())
        .collect()
}

/// 启动参数里带的文件：前端启动后取走一次
struct LaunchFiles(std::sync::Mutex<Vec<String>>);

#[tauri::command]
fn take_launch_files(files: tauri::State<'_, LaunchFiles>) -> Vec<String> {
    let mut list = files.0.lock().unwrap_or_else(|e| e.into_inner());
    list.drain(..).collect()
}

pub fn run() {
    let initial_files = collect_openable(std::env::args().skip(1));

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            // 已经有窗口了：第二次双击只是把路径送过来，不要再开新进程
            let files = collect_openable(argv);
            if files.is_empty() {
                return;
            }
            let _ = app.emit("open-files", files);
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .manage(LaunchFiles(std::sync::Mutex::new(initial_files)))
        .manage(Watchers::default())
        .setup(|app| {
            if let Ok(dir) = app.path().app_data_dir() {
                let _ = std::fs::create_dir_all(dir.join("cache"));
            }
            // 标题栏显示版本号，版本只在 Cargo.toml 维护
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_title(&format!("hangboMD {}", env!("CARGO_PKG_VERSION")));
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
            import_attachment,
            load_local_images,
            take_launch_files,
            open_privacy_settings
        ])
        .build(tauri::generate_context!())
        .expect("error while building hangboMD")
        .run(|app, event| {
            #[cfg(not(target_os = "macos"))]
            let _ = (&app, &event);
            // macOS：Finder / 右键「打开方式」里双击文档不会走命令行参数，
            // 而是由系统把文件以 RunEvent::Opened 的形式送到已运行的应用。
            // 这里既补发事件（前端已在运行时立刻打开），也塞进 LaunchFiles
            // （前端还没起来时，等它 onMount 后 take_launch_files 取走）。
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = &event {
                let files: Vec<String> = urls
                    .iter()
                    .filter_map(|url| url.to_file_path().ok())
                    .map(|path| path.to_string_lossy().to_string())
                    .filter(|path| {
                        let lower = path.to_lowercase();
                        lower.ends_with(".md")
                            || lower.ends_with(".markdown")
                            || lower.ends_with(".textpack")
                    })
                    .collect();
                if files.is_empty() {
                    return;
                }
                if let Some(state) = app.try_state::<LaunchFiles>() {
                    let mut pending = state.0.lock().unwrap_or_else(|e| e.into_inner());
                    for path in &files {
                        if !pending.contains(path) {
                            pending.push(path.clone());
                        }
                    }
                }
                let _ = app.emit("open-files", files);
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.unminimize();
                    let _ = window.set_focus();
                }
            }
        });
}

#[cfg(test)]
mod local_image_tests {
    use super::*;

    #[test]
    fn decodes_percent_escapes() {
        assert_eq!(percent_decode("a%20b.png"), "a b.png");
        assert_eq!(percent_decode("%E7%AC%94%E8%AE%B0"), "笔记");
        assert_eq!(percent_decode("plain"), "plain");
    }

    #[test]
    fn windows_absolute_path() {
        let p = resolve_local_path("C:\\Users\\x\\Desktop\\a.md", "C:\\Users\\tanha\\Desktop\\笔记\\1.png")
            .unwrap();
        assert_eq!(p.to_string_lossy(), "C:/Users/tanha/Desktop/笔记/1.png");
    }

    #[test]
    fn relative_path_uses_doc_dir() {
        let p = resolve_local_path("C:\\Users\\x\\Desktop\\a.md", "images/shot.png").unwrap();
        assert_eq!(p.to_string_lossy(), "C:/Users/x/Desktop/images/shot.png");
    }

    #[test]
    fn file_url_form() {
        let p = resolve_local_path("", "file:///C:/Users/tanha/1.png").unwrap();
        assert_eq!(p.to_string_lossy(), "C:/Users/tanha/1.png");
    }

    #[test]
    fn relative_without_doc_errors() {
        assert!(resolve_local_path("", "images/a.png").is_err());
    }
}

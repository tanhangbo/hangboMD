use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use base64::Engine as _;
use serde::{Deserialize, Serialize};
use tauri::Manager;

#[derive(Serialize, Clone)]
pub struct CacheEntry {
    pub name: String,
    pub ext: String,
    pub size: u64,
}

#[derive(Serialize)]
pub struct CacheData {
    pub mime: String,
    pub data: String,
}

#[derive(Serialize, Clone)]
pub struct CacheItem {
    pub name: String,
    pub ext: String,
    pub size: u64,
    pub refs: Vec<String>,
}

#[derive(Serialize)]
pub struct CleanResult {
    pub removed: usize,
    pub freed: u64,
    pub kept: usize,
}

#[derive(Serialize, Deserialize, Default)]
struct RefsFile {
    #[serde(default)]
    docs: HashMap<String, Vec<String>>,
}

pub fn root(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("cache");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

/// 单个缓存文件的绝对路径（给界面显示"图片真实位置"用）
pub fn path_of(app: &tauri::AppHandle, name: &str) -> Result<String, String> {
    if name.is_empty()
        || name.contains('/')
        || name.contains('\\')
        || name.contains("..")
    {
        return Err("bad cache name".into());
    }
    let path = root(app)?.join(name);
    Ok(path.to_string_lossy().to_string())
}

pub fn new_uuid() -> String {
    uuid::Uuid::new_v4().to_string()
}

fn normalize_ext(ext: &str) -> String {
    let e = ext.trim_start_matches('.').to_lowercase();
    if e.is_empty() || e.len() > 5 || !e.chars().all(|c| c.is_ascii_alphanumeric()) {
        "bin".to_string()
    } else {
        e
    }
}

/// 以指定 uuid 写入缓存（解包 textpack 时复用原 uuid）
pub fn store_named(app: &tauri::AppHandle, uuid: &str, ext: &str, bytes: &[u8]) -> Result<CacheEntry, String> {
    let dir = root(app)?;
    let ext = normalize_ext(ext);
    let name = format!("{}.{}", uuid, ext);
    fs::write(dir.join(&name), bytes).map_err(|e| e.to_string())?;
    Ok(CacheEntry {
        name,
        ext,
        size: bytes.len() as u64,
    })
}

/// 新建一份缓存资源（uuid 命名）
pub fn store_bytes(app: &tauri::AppHandle, bytes: &[u8], ext: &str) -> Result<CacheEntry, String> {
    store_named(app, &new_uuid(), ext, bytes)
}

pub fn file_for(app: &tauri::AppHandle, name: &str) -> Result<PathBuf, String> {
    if name.contains('/') || name.contains('\\') || name.contains("..") {
        return Err("非法的缓存资源名".to_string());
    }
    let path = root(app)?.join(name);
    if path.exists() {
        Ok(path)
    } else {
        Err(format!("缓存中找不到资源：{}", name))
    }
}

pub fn mime_for(ext: &str) -> &'static str {
    match ext.to_lowercase().as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "bmp" => "image/bmp",
        "svg" => "image/svg+xml",
        "ico" => "image/x-icon",
        "pdf" => "application/pdf",
        "txt" | "md" => "text/plain;charset=utf-8",
        "json" => "application/json",
        _ => "application/octet-stream",
    }
}

fn refs_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(root(app)?.join("refs.json"))
}

fn load_refs(app: &tauri::AppHandle) -> RefsFile {
    if let Ok(path) = refs_path(app) {
        if let Ok(text) = fs::read_to_string(path) {
            if let Ok(parsed) = serde_json::from_str::<RefsFile>(&text) {
                return parsed;
            }
        }
    }
    RefsFile::default()
}

fn save_refs(app: &tauri::AppHandle, refs: &RefsFile) -> Result<(), String> {
    let text = serde_json::to_string_pretty(refs).map_err(|e| e.to_string())?;
    fs::write(refs_path(app)?, text).map_err(|e| e.to_string())
}

/// 文档内容变化时登记它引用了哪些缓存资源（用于判定孤立资源）
pub fn publish_refs(app: &tauri::AppHandle, doc: &str, names: Vec<String>) -> Result<(), String> {
    if doc.is_empty() {
        return Ok(());
    }
    let mut refs = load_refs(app);
    refs.docs.insert(doc.to_string(), names);
    save_refs(app, &refs)
}

pub fn read_base64(app: &tauri::AppHandle, name: &str) -> Result<CacheData, String> {
    let path = file_for(app, name)?;
    let bytes = fs::read(&path).map_err(|e| e.to_string())?;
    let ext = path
        .extension()
        .map(|e| e.to_string_lossy().to_string())
        .unwrap_or_default();
    Ok(CacheData {
        mime: mime_for(&ext).to_string(),
        data: base64::engine::general_purpose::STANDARD.encode(bytes),
    })
}

pub fn list(app: &tauri::AppHandle) -> Result<Vec<CacheItem>, String> {
    let dir = root(app)?;
    let refs = load_refs(app);
    let mut out = Vec::new();
    for entry in fs::read_dir(&dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        if name == "refs.json" {
            continue;
        }
        let ext = path
            .extension()
            .map(|e| e.to_string_lossy().to_string())
            .unwrap_or_default();
        let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
        let mut used_by: Vec<String> = refs
            .docs
            .iter()
            .filter(|(_, names)| names.iter().any(|n| n == &name))
            .map(|(doc, _)| doc.clone())
            .collect();
        used_by.sort();
        out.push(CacheItem {
            name,
            ext,
            size,
            refs: used_by,
        });
    }
    out.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(out)
}

/// 手动清理孤立资源：没有任何文档引用、且超过 2 分钟（避免误删刚插入、尚未自动保存的内容）
pub fn clean_orphans(app: &tauri::AppHandle) -> Result<CleanResult, String> {
    let dir = root(app)?;
    let refs = load_refs(app);
    let referenced: HashSet<String> = refs
        .docs
        .values()
        .flat_map(|v| v.iter().cloned())
        .collect();
    let now = SystemTime::now();
    let mut removed = 0usize;
    let mut freed = 0u64;
    let mut kept = 0usize;
    for entry in fs::read_dir(&dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        if name == "refs.json" {
            continue;
        }
        if referenced.contains(&name) {
            kept += 1;
            continue;
        }
        let fresh = entry
            .metadata()
            .and_then(|m| m.modified())
            .map(|t| now.duration_since(t).unwrap_or(Duration::ZERO) < Duration::from_secs(120))
            .unwrap_or(false);
        if fresh {
            kept += 1;
            continue;
        }
        let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
        if fs::remove_file(&path).is_ok() {
            removed += 1;
            freed += size;
        }
    }
    Ok(CleanResult {
        removed,
        freed,
        kept,
    })
}

pub fn export(app: &tauri::AppHandle, name: &str, target: &str) -> Result<(), String> {
    let src = file_for(app, name)?;
    let dst = Path::new(target);
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent).ok();
    }
    fs::copy(&src, dst)
        .map(|_| ())
        .map_err(|e| format!("导出失败：{}", e))
}

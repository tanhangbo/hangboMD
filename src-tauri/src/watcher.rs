use std::collections::HashMap;
use std::path::Path;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use tauri::{AppHandle, Emitter, Manager};

#[derive(Default)]
pub struct Watchers {
    map: Mutex<HashMap<String, RecommendedWatcher>>,
    suppress: Mutex<HashMap<String, Instant>>,
}

/// 自己写文件前调用，避免把自家写入识别成外部变更
pub fn suppress(app: &AppHandle, path: &str) {
    if let Some(state) = app.try_state::<Watchers>() {
        if let Ok(mut m) = state.suppress.lock() {
            m.insert(path.to_string(), Instant::now());
        }
    }
}

fn is_suppressed(app: &AppHandle, path: &str) -> bool {
    if let Some(state) = app.try_state::<Watchers>() {
        if let Ok(mut m) = state.suppress.lock() {
            if let Some(t) = m.get(path) {
                if t.elapsed() < Duration::from_secs(3) {
                    return true;
                }
                m.remove(path);
            }
        }
    }
    false
}

pub fn watch(app: &AppHandle, path: &str) -> Result<(), String> {
    let state = app.state::<Watchers>();
    let mut map = state.map.lock().map_err(|e| e.to_string())?;
    if map.contains_key(path) {
        return Ok(());
    }
    let watched = path.to_string();
    let handle = app.clone();
    let mut watcher = notify::recommended_watcher(move |res: notify::Result<Event>| {
        if let Ok(event) = res {
            let hit = matches!(
                event.kind,
                EventKind::Modify(_) | EventKind::Create(_) | EventKind::Remove(_)
            );
            if hit && !is_suppressed(&handle, &watched) {
                let _ = handle.emit("doc-extern-changed", watched.clone());
            }
        }
    })
    .map_err(|e| e.to_string())?;

    watcher
        .watch(Path::new(path), RecursiveMode::NonRecursive)
        .map_err(|e| format!("监听文件失败：{}", e))?;
    map.insert(path.to_string(), watcher);
    Ok(())
}

pub fn unwatch(app: &AppHandle, path: &str) -> Result<(), String> {
    let state = app.state::<Watchers>();
    let mut map = state.map.lock().map_err(|e| e.to_string())?;
    map.remove(path);
    Ok(())
}

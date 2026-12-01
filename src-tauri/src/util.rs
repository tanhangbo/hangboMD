use std::path::Path;

/// 浏览器（WebView2 / WebKit）可以直接渲染的图片格式
pub fn is_displayable_image(ext: &str) -> bool {
    matches!(ext, "png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp" | "svg")
}

/// 属于图片、但可能无法直接渲染（需要转 png）的扩展名
pub fn is_any_image(ext: &str) -> bool {
    is_displayable_image(ext) || matches!(ext, "tif" | "tiff" | "ico" | "avif" | "heic" | "jfif")
}

/// 取扩展名（小写、不含点）
pub fn lower_ext(name: &str) -> String {
    Path::new(name)
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default()
}

/// 从 URL 里猜扩展名（去掉 query / fragment）
pub fn ext_from_url(url: &str) -> String {
    let path = url.split(['?', '#']).next().unwrap_or(url);
    let file = path.rsplit('/').next().unwrap_or(path);
    let ext = lower_ext(file);
    if ext.len() > 5 {
        String::new()
    } else {
        ext
    }
}

/// 压缩包内文件名净化：去掉路径分隔符与非法字符，限制长度
pub fn sanitize_file_name(name: &str) -> String {
    let base = name.rsplit(['/', '\\']).next().unwrap_or(name);
    let cleaned: String = base
        .chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
            c if c.is_control() => '_',
            c => c,
        })
        .collect();
    let trimmed = cleaned.trim().trim_start_matches('.').to_string();
    let mut result: String = trimmed.chars().take(80).collect();
    if result.is_empty() {
        result = "resource".to_string();
    }
    result
}

/// 压缩包内条目重名时追加 -2 / -3
pub fn dedupe_entry(entry: &str, used: &[String]) -> String {
    if !used.iter().any(|u| u == entry) {
        return entry.to_string();
    }
    let (dir, file) = match entry.rfind('/') {
        Some(i) => (&entry[..i + 1], &entry[i + 1..]),
        None => ("", entry),
    };
    let (stem, ext) = match file.rfind('.') {
        Some(i) => (&file[..i], &file[i..]),
        None => (file, ""),
    };
    for n in 2..1000 {
        let cand = format!("{}{}-{}{}", dir, stem, n, ext);
        if !used.iter().any(|u| u == &cand) {
            return cand;
        }
    }
    format!("{}{}-x{}", dir, stem, ext)
}

/// 原子写普通文本文件
pub fn atomic_write(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let ext = path
        .extension()
        .map(|e| e.to_string_lossy().to_string())
        .unwrap_or_default();
    let tmp = path.with_extension(format!("{}.tpad-tmp", ext));
    std::fs::write(&tmp, bytes)?;
    let written = std::fs::metadata(&tmp)?.len();
    if written as usize != bytes.len() {
        return Err(std::io::Error::new(
            std::io::ErrorKind::Other,
            "临时文件写入长度不一致",
        ));
    }
    replace_file(&tmp, path)
}

/// 覆盖式重命名：Unix 可直接覆盖，Windows 需要先删除目标再改名
pub fn replace_file(tmp: &Path, target: &Path) -> std::io::Result<()> {
    match std::fs::rename(tmp, target) {
        Ok(()) => Ok(()),
        Err(err) => {
            if cfg!(windows) && target.exists() {
                std::fs::remove_file(target)?;
                std::fs::rename(tmp, target)
            } else {
                Err(err)
            }
        }
    }
}

use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::Path;

use serde::{Deserialize, Serialize};
use zip::write::SimpleFileOptions;
use zip::CompressionMethod;
use zip::ZipArchive;
use zip::ZipWriter;

use crate::cache;
use crate::util;

#[derive(Serialize, Clone)]
pub struct OpenedResource {
    pub uuid: String,
    pub name: String,
    pub ext: String,
    pub entry: String,
    pub kind: String,
}

#[derive(Serialize)]
pub struct OpenedDoc {
    pub kind: String,
    pub markdown: String,
    pub resources: Vec<OpenedResource>,
}

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct PackItem {
    pub uuid: String,
    pub cache_name: String,
    pub file_name: String,
    pub kind: String,
    /// 打开旧 textpack 时沿用的原始条目路径，新建资源传 null
    pub entry: Option<String>,
}

#[derive(Serialize, Deserialize, Default, Clone)]
struct ManifestRes {
    #[serde(default)]
    path: String,
    #[serde(default)]
    name: String,
    #[serde(default)]
    uuid: String,
    #[serde(default)]
    kind: String,
}

#[derive(Serialize, Deserialize, Default, Clone)]
struct Manifest {
    #[serde(default)]
    version: u32,
    #[serde(default)]
    main: String,
    #[serde(default)]
    resources: Vec<ManifestRes>,
}

pub fn read_document(app: &tauri::AppHandle, path: &str) -> Result<OpenedDoc, String> {
    let p = Path::new(path);
    let ext = util::lower_ext(path);
    if ext == "textpack" {
        unpack(app, p)
    } else {
        let bytes = fs::read(p).map_err(|e| format!("读取失败：{}", e))?;
        Ok(OpenedDoc {
            kind: "md".to_string(),
            markdown: String::from_utf8_lossy(&bytes).to_string(),
            resources: Vec::new(),
        })
    }
}

fn unpack(app: &tauri::AppHandle, path: &Path) -> Result<OpenedDoc, String> {
    let file = File::open(path).map_err(|e| format!("打开失败：{}", e))?;
    let mut archive = ZipArchive::new(file).map_err(|e| format!("不是有效的 textpack：{}", e))?;

    // 1. 条目名清单（跳过目录）
    let mut names: Vec<String> = Vec::new();
    for i in 0..archive.len() {
        let entry = archive.by_index(i).map_err(|e| e.to_string())?;
        if !entry.is_dir() {
            names.push(entry.name().to_string());
        }
    }

    // 2. manifest（可选）
    let manifest: Manifest = match archive.by_name("manifest.json") {
        Ok(mut f) => {
            let mut text = String::new();
            f.read_to_string(&mut text).map_err(|e| e.to_string())?;
            serde_json::from_str(&text).unwrap_or_default()
        }
        Err(_) => Manifest::default(),
    };

    // 3. 主 md
    let main_entry = if !manifest.main.is_empty() && names.iter().any(|n| n == &manifest.main) {
        manifest.main.clone()
    } else if names.iter().any(|n| n == "main.md") {
        "main.md".to_string()
    } else {
        names
            .iter()
            .find(|n| n.to_lowercase().ends_with(".md"))
            .cloned()
            .unwrap_or_else(|| "main.md".to_string())
    };

    let mut markdown = String::new();
    if let Ok(mut f) = archive.by_name(&main_entry) {
        let mut raw = Vec::new();
        f.read_to_end(&mut raw).map_err(|e| e.to_string())?;
        markdown = String::from_utf8_lossy(&raw).to_string();
    }

    // 4. 其余条目 → 全部落进全局缓存（沿用 manifest 里的 uuid）
    let mut resources = Vec::new();
    let others: Vec<String> = names
        .iter()
        .filter(|n| *n != &main_entry && *n != "manifest.json")
        .cloned()
        .collect();

    for entry_name in others {
        let mut raw = Vec::new();
        {
            let mut f = archive
                .by_name(&entry_name)
                .map_err(|e| format!("读取 {} 失败：{}", entry_name, e))?;
            f.read_to_end(&mut raw).map_err(|e| e.to_string())?;
        }
        let file_name = entry_name
            .rsplit('/')
            .next()
            .unwrap_or(&entry_name)
            .to_string();
        let ext = util::lower_ext(&file_name);

        let matched = manifest.resources.iter().find(|r| r.path == entry_name);
        let uuid = match matched {
            Some(r) if !r.uuid.is_empty() => r.uuid.clone(),
            _ => cache::new_uuid(),
        };
        let kind = if util::is_any_image(&ext) || util::is_displayable_image(&ext) {
            "image"
        } else {
            "file"
        };

        cache::store_named(app, &uuid, &ext, &raw)?;
        resources.push(OpenedResource {
            uuid,
            name: file_name,
            ext,
            entry: entry_name,
            kind: kind.to_string(),
        });
    }

    Ok(OpenedDoc {
        kind: "textpack".to_string(),
        markdown,
        resources,
    })
}

/// 打包：主 md 中残留的 tp-cache / tp-attach 链接会被换成包内相对路径，
/// 这样解压出来的 textpack 是可以直接用普通 Markdown 工具打开的。
pub fn pack(
    app: &tauri::AppHandle,
    path: &str,
    markdown: &str,
    items: &[PackItem],
) -> Result<(), String> {
    let target = Path::new(path);
    let tmp = target.with_extension("tmp.textpack");
    let mut body = markdown.to_string();
    let mut manifest_res: Vec<ManifestRes> = Vec::new();
    let mut used: Vec<String> = Vec::new();
    let mut plan: Vec<(String, Vec<u8>)> = Vec::new();

    for item in items {
        let cache_file = cache::file_for(app, &item.cache_name)?;
        let bytes = fs::read(&cache_file).map_err(|e| format!("读取缓存资源失败：{}", e))?;

        let chosen = match &item.entry {
            Some(e) if !e.is_empty() => e.clone(),
            _ => format!("assets/{}", util::sanitize_file_name(&item.file_name)),
        };
        let entry = util::dedupe_entry(&chosen, &used);
        used.push(entry.clone());

        // 正文里的两种自定义协议 → 包内相对路径
        body = body.replace(&format!("tp-cache://{}", item.cache_name), &entry);
        body = body.replace(
            &format!("tp-attach://{}/{}", item.uuid, item.file_name),
            &entry,
        );

        manifest_res.push(ManifestRes {
            path: entry.clone(),
            name: item.file_name.clone(),
            uuid: item.uuid.clone(),
            kind: item.kind.clone(),
        });
        plan.push((entry, bytes));
    }

    // 写临时包
    let file = File::create(&tmp).map_err(|e| format!("创建临时文件失败：{}", e))?;
    let mut writer = ZipWriter::new(file);
    writer
        .start_file(
            "main.md",
            SimpleFileOptions::default().compression_method(CompressionMethod::Deflated),
        )
        .map_err(|e| e.to_string())?;
    writer
        .write_all(body.as_bytes())
        .map_err(|e| e.to_string())?;

    let manifest = Manifest {
        version: 1,
        main: "main.md".to_string(),
        resources: manifest_res,
    };
    let manifest_text =
        serde_json::to_string_pretty(&manifest).map_err(|e| e.to_string())?;
    writer
        .start_file(
            "manifest.json",
            SimpleFileOptions::default().compression_method(CompressionMethod::Deflated),
        )
        .map_err(|e| e.to_string())?;
    writer
        .write_all(manifest_text.as_bytes())
        .map_err(|e| e.to_string())?;

    for (entry, bytes) in &plan {
        writer
            .start_file(
                entry.as_str(),
                SimpleFileOptions::default().compression_method(CompressionMethod::Deflated),
            )
            .map_err(|e| e.to_string())?;
        writer.write_all(bytes).map_err(|e| e.to_string())?;
    }
    writer.finish().map_err(|e| e.to_string())?;

    // 校验临时包：条目数 + 每个条目可完整读出 + 大小一致
    verify(&tmp, plan.len() + 2, &plan)?;

    // 原子覆盖
    match util::replace_file(&tmp, target) {
        Ok(()) => Ok(()),
        Err(err) => Err(format!(
            "原文件可能被占用，写入失败。已保留临时文件：{}\n{}",
            tmp.display(),
            err
        )),
    }
}

fn verify(tmp: &Path, expected_count: usize, plan: &[(String, Vec<u8>)]) -> Result<(), String> {
    let fail = |msg: String| -> Result<(), String> {
        Err(format!("textpack 完整性校验失败，已保留临时文件 {}：{}", tmp.display(), msg))
    };

    let file = match File::open(tmp) {
        Ok(f) => f,
        Err(e) => return fail(e.to_string()),
    };
    let mut archive = match ZipArchive::new(file) {
        Ok(a) => a,
        Err(e) => return fail(e.to_string()),
    };
    if archive.len() != expected_count {
        return fail(format!(
            "条目数 {} != 期望 {}",
            archive.len(),
            expected_count
        ));
    }

    let mut sizes: std::collections::HashMap<String, u64> = std::collections::HashMap::new();
    for i in 0..archive.len() {
        let mut entry = match archive.by_index(i) {
            Ok(e) => e,
            Err(e) => return fail(e.to_string()),
        };
        let name = entry.name().to_string();
        let mut data = Vec::new();
        if let Err(e) = entry.read_to_end(&mut data) {
            return fail(format!("{} 读取失败：{}", name, e));
        }
        sizes.insert(name, data.len() as u64);
    }

    for (entry, bytes) in plan {
        match sizes.get(entry) {
            Some(size) if *size == bytes.len() as u64 => {}
            Some(size) => {
                return fail(format!("{} 大小不一致 {} != {}", entry, size, bytes.len()))
            }
            None => return fail(format!("缺少条目 {}", entry)),
        }
    }
    Ok(())
}

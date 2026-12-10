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

/// TextBundle/TextPack 规范：根目录 info.json（小写）+ text.md + assets/
const MAIN_ENTRY: &str = "text.md";
const INFO_ENTRY: &str = "info.json";

#[derive(Serialize)]
pub struct PackSummary {
    pub resources: usize,
    pub bytes: u64,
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

/// 写进 markdown 的路径要避开会破坏链接语法的字符：
/// 空格、圆括号、尖括号、井号、问号。中文原样保留（GitHub / VS Code / Typora 都认）。
/// `%` 一律不碰，否则已经写成 `%20` 的路径会被二次编码成 `%2520`。
fn encode_md_path(path: &str) -> String {
    path.chars()
        .flat_map(|c| match c {
            ' ' => "%20".chars().collect::<Vec<_>>(),
            '(' => "%28".chars().collect(),
            ')' => "%29".chars().collect(),
            '<' => "%3C".chars().collect(),
            '>' => "%3E".chars().collect(),
            '#' => "%23".chars().collect(),
            '?' => "%3F".chars().collect(),
            other => vec![other],
        })
        .collect()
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
    } else if names.iter().any(|n| n == MAIN_ENTRY) {
        MAIN_ENTRY.to_string()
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
        .filter(|n| {
            let lower = n.to_lowercase();
            *n != &main_entry && lower != "manifest.json" && lower != INFO_ENTRY
        })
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
) -> Result<PackSummary, String> {
    let target = Path::new(path);
    let tmp = target.with_extension("tmp.textpack");

    // 富文本编辑器偶尔会把协议里的冒号转义成 `\:`，先归一化，
    // 否则既补不进资源清单，正文里也换不掉。
    let mut body = normalize_protocol(markdown);

    // 前端漏传（例如 `<img src="tp-cache://…">` 没被列进清单）时，
    // 以正文里的引用为准补齐条目，保证 assets 不会空着。
    let plan_items = complete_items(&body, items);
    let mut manifest_res: Vec<ManifestRes> = Vec::new();
    let mut used: Vec<String> = Vec::new();
    let mut plan: Vec<(String, Vec<u8>)> = Vec::new();

    for item in &plan_items {
        let cache_file = cache::file_for(app, &item.cache_name)?;
        let bytes = fs::read(&cache_file).map_err(|e| format!("读取缓存资源失败：{}", e))?;

        let chosen = match &item.entry {
            Some(e) if !e.is_empty() => e.clone(),
            _ => format!("assets/{}", util::sanitize_file_name(&item.file_name)),
        };
        let entry = util::dedupe_entry(&chosen, &used);
        used.push(entry.clone());

        // 正文里的两种自定义协议 → 包内相对路径。
        // 文件名里的空格/括号要转义成 %20 之类，否则普通 Markdown 工具会在空格处截断。
        // 包内条目名和 manifest 仍用原始文件名，解包后按 URL 解码就能对上。
        let link = encode_md_path(&entry);
        body = body.replace(&format!("tp-cache://{}", item.cache_name), &link);
        body = body.replace(
            &format!("tp-attach://{}/{}", item.uuid, item.file_name),
            &link,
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
            MAIN_ENTRY,
            SimpleFileOptions::default().compression_method(CompressionMethod::Deflated),
        )
        .map_err(|e| e.to_string())?;
    writer
        .write_all(body.as_bytes())
        .map_err(|e| e.to_string())?;

    // TextPack 规范要求的根级 info.json（必须小写，MarkText 等按此校验）
    let info = serde_json::json!({
        "version": 2,
        "type": "net.daringfireball.markdown",
        "transient": false
    });
    writer
        .start_file(
            INFO_ENTRY,
            SimpleFileOptions::default().compression_method(CompressionMethod::Deflated),
        )
        .map_err(|e| e.to_string())?;
    writer
        .write_all(info.to_string().as_bytes())
        .map_err(|e| e.to_string())?;

    let manifest = Manifest {
        version: 1,
        main: MAIN_ENTRY.to_string(),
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

    // 即使没有资源也保留 assets/ 目录，TextBundle 规范和 MarkText 都按这个位置找图
    writer
        .add_directory(
            "assets",
            SimpleFileOptions::default().compression_method(CompressionMethod::Stored),
        )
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

    if body.contains("tp-cache://") || body.contains("tp-attach://") {
        return Err("打包后正文里仍有 tp-cache / tp-attach 引用，已放弃覆盖原文件".to_string());
    }

    // 校验临时包：条目数 + 每个条目可完整读出 + 大小一致
    verify(&tmp, plan.len() + 4, &plan)?;

    let total_bytes = plan.iter().map(|(_, bytes)| bytes.len() as u64).sum();

    // 原子覆盖
    match util::replace_file(&tmp, target) {
        Ok(()) => Ok(PackSummary { resources: plan.len(), bytes: total_bytes }),
        Err(err) => Err(format!(
            "原文件可能被占用，写入失败。已保留临时文件：{}\n{}",
            tmp.display(),
            err
        )),
    }
}

/// 把 `tp-cache:\://` / `tp-attach:\://`（富文本转义出的反斜杠）还原成正常协议
fn normalize_protocol(markdown: &str) -> String {
    let mut out = String::with_capacity(markdown.len());
    let mut rest = markdown;
    while let Some(pos) = rest.find("tp-") {
        out.push_str(&rest[..pos]);
        let tail = &rest[pos..];
        let mut prefix_len = 0;
        for candidate in ["tp-cache", "tp-attach"] {
            if tail.starts_with(candidate) {
                prefix_len = candidate.len();
                break;
            }
        }
        if prefix_len == 0 {
            out.push_str("tp-");
            rest = &tail[3..];
            continue;
        }
        out.push_str(&tail[..prefix_len]);
        let after = &tail[prefix_len..];
        let mut i = 0;
        while after[i..].starts_with('\\') {
            i += 1;
        }
        if after[i..].starts_with("://") {
            out.push_str("://");
            rest = &after[i + 3..];
        } else {
            rest = after;
        }
    }
    out.push_str(rest);
    out
}

/// 以正文里的 tp-cache / tp-attach 引用为准补齐打包清单
fn complete_items(markdown: &str, provided: &[PackItem]) -> Vec<PackItem> {
    let mut items: Vec<PackItem> = provided.to_vec();

    let mut push = |uuid: String, cache_name: String, file_name: String, kind: &str| {
        if items.iter().any(|i| i.cache_name == cache_name) {
            return;
        }
        items.push(PackItem {
            uuid,
            cache_name,
            file_name,
            kind: kind.to_string(),
            entry: None,
        });
    };

    for name in scan_refs(markdown, "tp-cache://") {
        let uuid = name.split('.').next().unwrap_or(&name).to_string();
        let ext = name.rsplit('.').next().unwrap_or("png").to_string();
        let short: String = uuid.chars().take(8).collect();
        push(uuid, name.clone(), format!("image-{}.{}", short, ext), "image");
    }

    for (uuid, file_name) in scan_attachments(markdown) {
        let cache_name = format!(
            "{}.{}",
            uuid,
            file_name.rsplit('.').next().unwrap_or("bin")
        );
        push(uuid, cache_name, file_name, "file");
    }

    items
}

fn is_ref_char(c: char) -> bool {
    c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-')
}

fn scan_refs(markdown: &str, prefix: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut rest = markdown;
    while let Some(pos) = rest.find(prefix) {
        let tail = &rest[pos + prefix.len()..];
        let token: String = tail.chars().take_while(|c| is_ref_char(*c)).collect();
        if !token.is_empty() && !out.contains(&token) {
            out.push(token);
        }
        rest = tail;
    }
    out
}

fn scan_attachments(markdown: &str) -> Vec<(String, String)> {
    let mut out: Vec<(String, String)> = Vec::new();
    // 形如 <uuid>/<文件名>，文件名里可能带中文
    let mut rest = markdown;
    while let Some(pos) = rest.find("tp-attach://") {
        let tail = &rest[pos + "tp-attach://".len()..];
        let uuid: String = tail
            .chars()
            .take_while(|c| c.is_ascii_alphanumeric() || *c == '-')
            .collect();
        let after = &tail[uuid.len()..];
        if after.starts_with('/') {
            let name: String = after[1..]
                .chars()
                .take_while(|c| *c != ')' && *c != '"' && *c != '\'' && !c.is_whitespace())
                .collect();
            if !uuid.is_empty() && !name.is_empty() {
                let decoded = percent_decode(&name);
                if !out.iter().any(|(u, n)| u == &uuid && n == &decoded) {
                    out.push((uuid.clone(), decoded));
                }
            }
        }
        rest = &tail[uuid.len()..];
    }
    out
}

fn percent_decode(input: &str) -> String {
    let mut out: Vec<u8> = Vec::new();
    let bytes = input.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Some(hi), Some(lo)) = (hex_val(bytes[i + 1]), hex_val(bytes[i + 2])) {
                out.push(hi * 16 + lo);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

fn hex_val(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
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

import type { TabState } from "../stores/app";
import type { PackItem } from "./ipc";

const CACHE_RE = /tp-cache:\/\/([A-Za-z0-9._-]+)/g;
const ATTACH_RE = /tp-attach:\/\/([A-Za-z0-9-]+)\/([^)\s"']+)/g;

export function attachmentCacheName(uuid: string, fileName: string): string {
  const ext = fileName.includes(".") ? fileName.split(".").pop() ?? "bin" : "bin";
  return `${uuid}.${ext}`;
}

/** 正文中引用到的所有缓存资源名（uuid.ext），用于登记引用、判断孤立资源 */
export function collectCacheNames(content: string): string[] {
  const out = new Set<string>();
  for (const m of content.matchAll(CACHE_RE)) out.add(m[1]);
  for (const m of content.matchAll(ATTACH_RE)) out.add(attachmentCacheName(m[1], m[2]));
  return [...out];
}

/** 保存 textpack 时提交给后端的资源清单 */
export function buildPackItems(tab: TabState, content: string = tab.content): PackItem[] {
  const items: PackItem[] = [];
  const seen = new Set<string>();

  for (const m of content.matchAll(CACHE_RE)) {
    const cacheName = m[1];
    if (seen.has(cacheName)) continue;
    seen.add(cacheName);
    const ext = cacheName.split(".").pop() ?? "png";
    items.push({
      uuid: cacheName.split(".")[0],
      cacheName,
      fileName: tab.names[cacheName] ?? `image.${ext}`,
      kind: "image",
      entry: tab.layout[cacheName] ?? null,
    });
  }

  for (const m of content.matchAll(ATTACH_RE)) {
    const uuid = m[1];
    const fileName = m[2];
    const cacheName = attachmentCacheName(uuid, fileName);
    if (seen.has(cacheName)) continue;
    seen.add(cacheName);
    items.push({
      uuid,
      cacheName,
      fileName,
      kind: "file",
      entry: tab.layout[cacheName] ?? null,
    });
  }

  return items;
}

export function baseName(path: string): string {
  const segments = path.split(/[\\/]/);
  return segments[segments.length - 1] || path;
}

export function dirName(path: string): string {
  const normalized = path.replace(/\\/g, "/");
  const index = normalized.lastIndexOf("/");
  if (index <= 0) return normalized;
  return path.slice(0, index);
}

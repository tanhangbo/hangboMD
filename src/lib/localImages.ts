/**
 * 本地图片：文档里写 `![](images/a.png)`、`![](C:\Pics\a.png)`、`file:///…`
 * 时按文档所在目录解析成绝对路径，读成 blob URL 显示。原始 markdown 一个字都不改。
 */
import { api, cleanError, isPermissionDenied } from "./ipc";
import { escapeImagePaths } from "./markdown";

export interface LocalImageInfo {
  path: string;
  url?: string;
  error?: string;
  /** macOS TCC / Windows ACL 没放开这个路径 */
  perm?: boolean;
}

const store = new Map<string, Map<string, LocalImageInfo>>();
const loaded = new Map<string, Set<string>>();
const inflight = new Map<string, Promise<void>>();

/**
 * 解析完成后通知视图重绘。
 * 打开文件的瞬间 Preview / RichEditor 往往已经渲染完，而 `load_local_images`
 * 还在 IPC 往返中——没有这个通知，图片就一直是"未解析"的占位，直到切标签重建组件。
 */
const listeners = new Set<() => void>();

export function onLocalImagesChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      /* 单个订阅者出错不影响其他 */
    }
  }
}

const SKIP = /^(tp-cache:|tp-attach:|https?:|data:|blob:|#|\/\/)/i;

function tidy(src: string): string {
  return src.trim().replace(/^<|>$/g, "");
}

/**
 * 统一成可比较的键：markdown-it 会把反斜杠转成 %5C（`C:\Users\a.png` → `C:%5CUsers%5Ca.png`），
 * 正文里却是原始反斜杠，两边必须归一化才能对上。
 */
export function keyOf(src: string): string {
  const value = tidy(src);
  try {
    // 中文目录、反斜杠、空格都会被编码成 %XX，整串解回来才能和正文对上
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** 判断是不是需要按本地路径解析的图片地址 */
export function isLocalSrc(src: string): boolean {
  const value = keyOf(src);
  if (!value || SKIP.test(value)) return false;
  if (/^file:/i.test(value)) return true;
  // 绝对路径（C:\ / C:/）与相对路径（./ ../ images/ 或裸文件名）
  return /^([a-zA-Z]:[\\/]|\/|\.{0,2}\/)/.test(value) || /\.(png|jpe?g|gif|webp|bmp|svg|ico|avif)(\?.*)?$/i.test(value);
}

/** 正文里所有本地图片地址（markdown 语法 + <img src>），去重 */
export function localSrcsOf(content: string): string[] {
  const out = new Set<string>();
  // 路径里的空格先转成 %20 再抽，否则正则会停在第一个空格上，
  // `assets/驱动 - ZMQ.png` 只抽到 `assets/驱动`，这张图永远不会被请求
  const escaped = escapeImagePaths(content);
  for (const match of escaped.matchAll(/!\[[^\]]*\]\(\s*(<[^>]*>|[^)\s>]+)/g)) {
    const src = keyOf(match[1]);
    if (isLocalSrc(src)) out.add(src);
  }
  for (const match of escaped.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)) {
    const src = keyOf(match[1]);
    if (isLocalSrc(src)) out.add(src);
  }
  return [...out];
}

function bucket(tabId: string): Map<string, LocalImageInfo> {
  let map = store.get(tabId);
  if (!map) {
    map = new Map();
    store.set(tabId, map);
  }
  return map;
}

function base64ToBlob(b64: string, mime: string): Blob {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime || "application/octet-stream" });
}

/** 解析并加载正文里的本地图片，返回加载失败的数量 */
export async function loadLocalImages(
  tabId: string,
  docPath: string,
  content: string,
  force = false,
): Promise<number> {
  const pending = localSrcsOf(content).filter((src) => {
    if (force) {
      const known = bucket(tabId).get(src);
      return !known?.url;
    }
    return !loaded.get(tabId)?.has(src);
  });
  if (pending.length === 0) return 0;

  const running = inflight.get(tabId);
  if (running) await running.catch(() => undefined);

  const task = (async () => {
    const map = bucket(tabId);
    let done = loaded.get(tabId);
    if (!done) {
      done = new Set<string>();
      loaded.set(tabId, done);
    }

    // 一次只要 4 张：base64 走 IPC 是整串字符串，10 张大图一次回传会有几十 MB，
    // 光是反序列化就会卡住主线程（表现：点哪都没反应，只有滚轮还动）。
    const BATCH = 4;
    for (let start = 0; start < pending.length; start += BATCH) {
      const batch = pending.slice(start, start + BATCH);
      const results = await api.loadLocalImages(docPath, batch).catch(() => []);
      for (const src of batch) {
        const hit = results.find((item) => item.src === src);
        if (!hit) continue;
        done.add(src);
        if (hit.error) {
          map.set(src, {
            path: hit.path || src,
            error: cleanError(hit.error),
            perm: isPermissionDenied(hit.error),
          });
          continue;
        }
        // atob + 逐字节转 Uint8Array 是同步的，大图单独给一帧让出主线程
        if (hit.data.length > 1_500_000) {
          await new Promise((resolve) => window.setTimeout(resolve, 0));
        }
        const previous = map.get(src);
        if (previous?.url) URL.revokeObjectURL(previous.url);
        map.set(src, {
          path: hit.path,
          url: URL.createObjectURL(base64ToBlob(hit.data, hit.mime)),
        });
      }
      // 每批都通知：图分批出现，比"等全部解完一起蹦出来"感觉快，重绘有 120ms 合并
      notify();
    }
  })();

  inflight.set(tabId, task);
  try {
    await task;
  } finally {
    inflight.delete(tabId);
  }
  const map = bucket(tabId);
  return pending.filter((src) => map.get(src)?.error).length;
}

export function localImage(tabId: string, src: string): LocalImageInfo | undefined {
  return store.get(tabId)?.get(keyOf(src));
}

export function forgetLocalImages(tabId: string): void {
  const map = store.get(tabId);
  map?.forEach((info) => info.url && URL.revokeObjectURL(info.url));
  store.delete(tabId);
  loaded.delete(tabId);
}

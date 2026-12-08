import { api } from "./ipc";

/** uuid 命名的缓存资源 → 可直接给 <img> 用的 blob URL */

const resolved = new Map<string, string>();
const inflight = new Map<string, Promise<string>>();

function base64ToBlob(b64: string, mime: string): Blob {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/** 同时最多 3 张在解码：一次并发十几张、每张几 MB 的 base64 会顶住主线程 */
const MAX_PARALLEL = 3;
let running = 0;
const queue: Array<() => void> = [];

function acquire(): Promise<void> {
  if (running < MAX_PARALLEL) {
    running += 1;
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => queue.push(resolve));
}

function release(): void {
  const next = queue.shift();
  if (next) next();
  else running -= 1;
}

export function cacheUrl(name: string): Promise<string> {
  const cached = resolved.get(name);
  if (cached) return Promise.resolve(cached);
  const pending = inflight.get(name);
  if (pending) return pending;

  const task = acquire()
    .then(() => api.cacheRead(name))
    .then(({ mime, data }) => {
      const url = URL.createObjectURL(base64ToBlob(data, mime));
      resolved.set(name, url);
      return url;
    })
    .finally(() => {
      inflight.delete(name);
      release();
    });

  inflight.set(name, task);
  return task;
}

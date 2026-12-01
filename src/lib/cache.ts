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

export function cacheUrl(name: string): Promise<string> {
  const cached = resolved.get(name);
  if (cached) return Promise.resolve(cached);
  const pending = inflight.get(name);
  if (pending) return pending;

  const task = api
    .cacheRead(name)
    .then(({ mime, data }) => {
      const url = URL.createObjectURL(base64ToBlob(data, mime));
      resolved.set(name, url);
      inflight.delete(name);
      return url;
    })
    .catch((err) => {
      inflight.delete(name);
      throw err;
    });

  inflight.set(name, task);
  return task;
}

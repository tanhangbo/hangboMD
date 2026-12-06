import { invoke } from "@tauri-apps/api/core";

export interface DirEntry {
  name: string;
  path: string;
  dir: boolean;
}

export interface CacheEntry {
  name: string;
  ext: string;
  size: number;
}

export interface LocalImageResult {
  src: string;
  path: string;
  mime: string;
  data: string;
  error: string;
}

export interface CacheData {
  mime: string;
  data: string;
}

export interface CacheItem {
  name: string;
  ext: string;
  size: number;
  refs: string[];
}

export interface CleanResult {
  removed: number;
  freed: number;
  kept: number;
}

export interface OpenedResource {
  uuid: string;
  name: string;
  ext: string;
  entry: string;
  kind: string;
}

export interface OpenedDoc {
  kind: string;
  markdown: string;
  resources: OpenedResource[];
}

export interface PackItem {
  uuid: string;
  cacheName: string;
  fileName: string;
  kind: "image" | "file";
  entry: string | null;
}

export interface PackSummary {
  resources: number;
  bytes: number;
}

export const api = {
  listDir: (path: string) => invoke<DirEntry[]>("list_dir", { path }),
  readDoc: (path: string) => invoke<OpenedDoc>("read_document", { path }),
  saveText: (path: string, content: string) => invoke<void>("save_text", { path, content }),
  packTextpack: (path: string, markdown: string, items: PackItem[]) =>
    invoke<PackSummary>("pack_textpack", { path, markdown, items }),
  importImage: (path: string) => invoke<CacheEntry>("import_image", { path }),
  importAttachment: (path: string) => invoke<CacheEntry>("import_attachment", { path }),
  storeImageBase64: (data: string, ext: string) =>
    invoke<CacheEntry>("store_image_base64", { data, ext }),
  fetchRemoteImage: (url: string) => invoke<CacheEntry>("fetch_remote_image", { url }),
  takeLaunchFiles: () => invoke<string[]>("take_launch_files"),
  loadLocalImages: (docPath: string, srcs: string[]) =>
    invoke<LocalImageResult[]>("load_local_images", { docPath, srcs }),
  cacheRead: (name: string) => invoke<CacheData>("cache_read", { name }),
  cacheList: () => invoke<CacheItem[]>("cache_list"),
  cachePath: (name: string) => invoke<string>("cache_path", { name }),
  publishRefs: (doc: string, names: string[]) => invoke<void>("publish_doc_refs", { doc, names }),
  cleanOrphans: () => invoke<CleanResult>("cache_clean_orphans"),
  cacheExport: (name: string, target: string) => invoke<void>("cache_export", { name, target }),
  watchFile: (path: string) => invoke<void>("watch_file", { path }),
  unwatchFile: (path: string) => invoke<void>("unwatch_file", { path }),
};

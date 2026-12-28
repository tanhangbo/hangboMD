import { APP_VERSION } from "./lib/version";
import { For, Show, createEffect, createMemo, createSignal, onCleanup, onMount } from "solid-js";
import { createStore } from "solid-js/store";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { listen } from "@tauri-apps/api/event";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";

import Sidebar from "./components/Sidebar";
import SourceEditor from "./components/SourceEditor";
import Preview from "./components/Preview";
import RichEditor from "./components/RichEditor";
import { richEditor } from "./lib/richBridge";
import Modal, { type ModalButton } from "./components/Modal";
import SettingsModal from "./components/SettingsModal";
import CachePanel from "./components/CachePanel";
import { type MenuGroup } from "./components/MenuBar";
import TitleBar from "./components/TitleBar";
import SplitView from "./components/SplitView";
import StyleBar from "./components/StyleBar";
import type { SidebarPanel } from "./components/Sidebar";
import type { ThemeId } from "./stores/app";

import { api, cleanError, isPermissionDenied, type CacheEntry, type OpenedDoc } from "./lib/ipc";
import { bridge } from "./lib/bridge";
import { extractOutline, type OutlineItem } from "./lib/outline";
import { clearRemoteError, setRemoteError } from "./lib/remoteStatus";
import { EMPTY_FORMAT, type FormatState } from "./lib/formatState";
import { loadLocalImages, localSrcsOf } from "./lib/localImages";
import { rewriteImageWidth } from "./lib/markdownImages";
import { encodeMdPath } from "./lib/markdown";
import {
  buildPackItems,
  baseName,
  collectCacheNames,
  dirName,
} from "./lib/textpack";
import {
  defaultSettings,
  loadSettings,
  persistSettings,
  MAX_TABS,
  type Settings,
  type TabState,
  type ViewMode,
} from "./stores/app";

function buildMenus(
  paper: boolean,
  paperWidth: number,
  theme: ThemeId,
  sidebar: SidebarPanel | null,
): MenuGroup[] {
  return [
  {
    label: "文件",
    mnemonic: "f",
    entries: [
      { id: "file.new", label: "新建", shortcut: "Ctrl+N" },
      { id: "file.open", label: "打开…", shortcut: "Ctrl+O" },
      { id: "file.save", label: "保存", shortcut: "Ctrl+S" },
      { id: "file.saveas", label: "另存为…", shortcut: "Ctrl+Shift+S" },
      { separator: true },
      { id: "file.close", label: "关闭标签", shortcut: "Ctrl+W" },
    ],
  },
  {
    label: "编辑",
    mnemonic: "e",
    entries: [
      { id: "edit.undo", label: "撤销", shortcut: "Ctrl+Z" },
      { id: "edit.redo", label: "重做", shortcut: "Ctrl+Y" },
      { separator: true },
      { id: "edit.cut", label: "剪切", shortcut: "Ctrl+X" },
      { id: "edit.copy", label: "复制", shortcut: "Ctrl+C" },
      { id: "edit.paste", label: "粘贴", shortcut: "Ctrl+V" },
      { separator: true },
      { id: "edit.selectall", label: "全选", shortcut: "Ctrl+A" },
      { id: "doc.search", label: "查找", shortcut: "Ctrl+F" },
      { separator: true },
      { id: "fmt.bold", label: "加粗", shortcut: "Ctrl+B" },
      { id: "fmt.italic", label: "斜体", shortcut: "Ctrl+I" },
      { id: "fmt.code", label: "行内代码" },
      { id: "fmt.codeblock", label: "代码块" },
      { id: "fmt.strike", label: "删除线" },
      { id: "fmt.task", label: "任务清单" },
      { id: "fmt.quote", label: "引用" },
      { id: "fmt.h1", label: "一级标题" },
      { id: "fmt.h2", label: "二级标题" },
      { id: "fmt.ul", label: "无序列表" },
      { id: "fmt.ol", label: "有序列表" },
    ],
  },
  {
    label: "插入",
    mnemonic: "i",
    entries: [
      { id: "insert.image", label: "图片…" },
      { id: "insert.attachment", label: "附件…" },
      { separator: true },
      { id: "fmt.link", label: "链接" },
      { id: "fmt.table", label: "表格" },
      { id: "fmt.hr", label: "分隔线" },
    ],
  },
  {
    label: "视图",
    mnemonic: "v",
    entries: [
      { id: "view.source", label: "源码模式" },
      { id: "view.split", label: "源码 + 预览双栏" },
      { id: "view.rich", label: "预览编辑模式" },
      { separator: true },
      { id: "view.paper", label: "编辑模式 Word 纸张（页边 + 阴影）", checked: paper },
      { id: "view.paper.narrow", label: "纸张宽度：窄 (680)", checked: paperWidth === 680 },
      { id: "view.paper.std", label: "纸张宽度：标准 (820)", checked: paperWidth === 820 },
      { id: "view.paper.wide", label: "纸张宽度：宽 (1040)", checked: paperWidth === 1040 },
      { id: "view.paper.full", label: "纸张宽度：铺满", checked: paperWidth === 0 },
      { separator: true },
      { id: "app.settings", label: "字体设置" },
      { id: "app.cache", label: "资源缓存" },
      { separator: true },
      { id: "view.side.files", label: "侧栏：文件列表", checked: sidebar === "tree" },
      { id: "view.side.outline", label: "侧栏：大纲", checked: sidebar === "outline" },
      { id: "view.side.hide", label: "隐藏侧栏", checked: sidebar === null },
      { separator: true },
      { id: "theme.light", label: "主题：浅灰", checked: theme === "light" },
      { id: "theme.orange", label: "主题：暖橙", checked: theme === "orange" },
      { id: "theme.green", label: "主题：森林绿", checked: theme === "green" },
      { id: "theme.dark", label: "主题：酷黑", checked: theme === "dark" },
    ],
  },
  {
    label: "帮助",
    mnemonic: "h",
    entries: [
      { id: "help.shortcuts", label: "快捷键" },
      { id: "help.about", label: "关于 hangboMD" },
    ],
  },
  ];
}

interface AppState {
  tabs: TabState[];
  activeId: string | null;
  rootDir: string | null;
  settings: Settings;
}

interface ModalSpec {
  title: string;
  message: string;
  buttons: ModalButton[];
  resolve: (value: string) => void;
}

function newId(): string {
  return crypto.randomUUID();
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export default function App() {
  const [state, setState] = createStore<AppState>({
    tabs: [],
    activeId: null,
    rootDir: null,
    settings: loadSettings(),
  });

  const [modal, setModal] = createSignal<ModalSpec | null>(null);
  const [toast, setToast] = createSignal<string | null>(null);
  const [showSettings, setShowSettings] = createSignal(false);
  // 侧栏面板：null = 折叠（默认折叠，像 Obsidian 那样点图标展开、再点收起）
  const [sidebarPanel, setSidebarPanel] = createSignal<SidebarPanel | null>(null);
  // 侧栏重扫计数：同一目录下切标签时也要把目录里的其他文件重新列一遍
  const [dirTick, setDirTick] = createSignal(0);
  const [showCache, setShowCache] = createSignal(false);
  const [saving, setSaving] = createSignal(false);
  // 开机相位：启动参数里的文件还没读完时，别先闪一下「打开文件 / 新建文档」空态
  const [booting, setBooting] = createSignal(true);
  // 样式工具栏的高亮状态：选区 / 光标一动就重读一次
  const [fmtVersion, setFmtVersion] = createSignal(0);

  const active = () => state.tabs.find((tab) => tab.id === state.activeId) ?? null;
  const isDark = () => state.settings.theme === "dark";

  // 主题挂在 <html data-theme> 上，chrome 与编辑区配色都由 CSS 变量接管
  createEffect(() => {
    document.documentElement.dataset.theme = state.settings.theme;
  });
  const outline = createMemo(() => {
    const tab = active();
    return tab ? extractOutline(tab.content) : [];
  });

  let toastTimer: number | undefined;
  function notify(message: string) {
    setToast(message);
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => setToast(null), 4000);
  }

  function ask(title: string, message: string, buttons?: ModalButton[]): Promise<string> {
    return new Promise((resolve) => {
      setModal({
        title,
        message,
        buttons: buttons ?? [{ label: "知道了", value: "ok" }],
        resolve,
      });
    });
  }

  function answer(value: string) {
    const current = modal();
    if (!current) return;
    setModal(null);
    current.resolve(value);
  }

  // ── 打开 / 新建 / 关闭 ─────────────────────────────────────────────

  function guardTabLimit(): boolean {
    if (state.tabs.length >= MAX_TABS) {
      void ask(
        "标签页已达上限",
        `最多同时打开 ${MAX_TABS} 个标签页，请先关闭部分标签页后再打开新文件。`,
        [{ label: "知道了", value: "ok" }],
      );
      return false;
    }
    return true;
  }

  function materialize(doc: OpenedDoc) {
    let content = doc.markdown;
    const layout: Record<string, string> = {};
    const names: Record<string, string> = {};
    const sorted = [...doc.resources].sort((a, b) => b.entry.length - a.entry.length);
    for (const resource of sorted) {
      const cacheName = `${resource.uuid}.${resource.ext}`;
      layout[cacheName] = resource.entry;
      names[cacheName] = resource.name;
      const link =
        resource.kind === "image"
          ? `tp-cache://${cacheName}`
          : `tp-attach://${resource.uuid}/${resource.name}`;
      // 正文里的资源路径可能带 %20 转义（打包时写过），用编码形式再匹配一次，
      // 否则 textpack 里带空格的图片会一直停在 assets/ 相对路径上显示不出来
      const encodedEntry = encodeMdPath(resource.entry);
      content = content.split(`./${resource.entry}`).join(link);
      content = content.split(resource.entry).join(link);
      if (encodedEntry !== resource.entry) {
        content = content.split(`./${encodedEntry}`).join(link);
        content = content.split(encodedEntry).join(link);
      }
    }
    return { content, layout, names };
  }

  /** 目录跟着当前文档走：切到另一个标签时，左侧树换成它所在的文件夹并重扫 */
  function syncDirToTab(tab: TabState | undefined) {
    if (!tab?.path) return;
    const dir = dirName(tab.path);
    if (state.rootDir !== dir) setState("rootDir", dir);
    // 同目录也要重扫，否则别处新增/删除的 md 看不到
    setDirTick((n) => n + 1);
  }

  function selectTab(id: string) {
    setState("activeId", id);
    syncDirToTab(state.tabs.find((tab) => tab.id === id));
  }

  async function openPath(path: string) {
    const existing = state.tabs.find((tab) => tab.path === path);
    if (existing) {
      selectTab(existing.id);
      return;
    }
    // 侧栏里连点同一个文件时，读盘还没回来就会连开好几个标签；这里做重入保护
    if (openingPaths.has(path)) return;
    openingPaths.add(path);
    if (!guardTabLimit()) {
      openingPaths.delete(path);
      return;
    }

    try {
      const doc = await api.readDoc(path);
      const prepared = materialize(doc);
      const tab: TabState = {
        id: newId(),
        path,
        kind: /\.textpack$/i.test(path) ? "textpack" : "md",
        content: prepared.content,
        saved: prepared.content,
        view: "rich",
        layout: prepared.layout,
        names: prepared.names,
      };
      setState("tabs", (tabs) => [...tabs, tab]);
      setState("activeId", tab.id);
      setState("rootDir", dirName(path));
      setDirTick((n) => n + 1);
      // 打开文件就把左侧文件面板带出来（Markra 那样一直能看见目录）
      setSidebarPanel("tree");
      void api.watchFile(path).catch(() => {});
      publishRefsFor(tab);
      // 打开就先把外链图片拉到本地缓存，预览不再依赖网络
      void pullRemoteImages(tab.id);
      // 同时解析文档里的本地图片（相对路径 / 绝对路径 / file://）
      void loadLocalImages(tab.id, tab.path ?? "", tab.content);
    } catch (err) {
      if (isPermissionDenied(err)) {
        await askPermission(dirName(path));
        return;
      }
      await ask("打开失败", cleanError(err), [{ label: "知道了", value: "ok" }]);
    } finally {
      openingPaths.delete(path);
    }
  }

  function newTab() {
    if (!guardTabLimit()) return;
    const tab: TabState = {
      id: newId(),
      path: null,
      kind: "md",
      content: "",
      saved: "",
      view: "rich",
      layout: {},
      names: {},
    };
    setState("tabs", (tabs) => [...tabs, tab]);
    setState("activeId", tab.id);
  }

  async function closeTab(id: string) {
    const tab = state.tabs.find((item) => item.id === id);
    if (!tab) return;
    if (tab.content !== tab.saved) {
      const answerValue = await ask(
        "未保存的修改",
        `「${tab.path ? baseName(tab.path) : "未命名"}」有未保存的修改，关闭后将丢失。`,
        [
          { label: "取消", value: "cancel" },
          { label: "关闭不保存", value: "close", danger: true },
        ],
      );
      if (answerValue !== "close") return;
    }

    const index = state.tabs.findIndex((item) => item.id === id);
    const path = tab.path;
    const remaining = state.tabs.filter((item) => item.id !== id);
    setState("tabs", remaining);
    if (state.activeId === id) {
      const next = remaining[Math.min(index, remaining.length - 1)];
      setState("activeId", next ? next.id : null);
      syncDirToTab(next);
    }
    if (path && !remaining.some((item) => item.path === path)) {
      void api.unwatchFile(path).catch(() => {});
    }
  }

  /** 关闭除 id 之外的所有标签；有未保存的只弹一次汇总确认 */
  async function closeOthers(id: string) {
    const others = state.tabs.filter((tab) => tab.id !== id);
    if (others.length === 0) return;
    const unsaved = others.filter((tab) => tab.content !== tab.saved);
    if (unsaved.length > 0) {
      const answerValue = await ask(
        "未保存的修改",
        `另外 ${unsaved.length} 个标签有未保存的修改，关闭后会丢失。`,
        [
          { label: "取消", value: "cancel" },
          { label: "关闭其他", value: "close", danger: true },
        ],
      );
      if (answerValue !== "close") return;
    }
    const keep = state.tabs.find((tab) => tab.id === id);
    for (const tab of others) {
      if (tab.path) void api.unwatchFile(tab.path).catch(() => {});
    }
    setState("tabs", keep ? [keep] : []);
    setState("activeId", keep ? keep.id : null);
    if (keep) syncDirToTab(keep);
  }

  /** 关闭全部标签；未保存的只弹一次汇总确认 */
  async function closeAll() {
    if (state.tabs.length === 0) return;
    const unsaved = state.tabs.filter((tab) => tab.content !== tab.saved);
    if (unsaved.length > 0) {
      const answerValue = await ask(
        "未保存的修改",
        `${unsaved.length} 个标签有未保存的修改，全部关闭后会丢失。`,
        [
          { label: "取消", value: "cancel" },
          { label: "全部关闭", value: "close", danger: true },
        ],
      );
      if (answerValue !== "close") return;
    }
    for (const tab of state.tabs) {
      if (tab.path) void api.unwatchFile(tab.path).catch(() => {});
    }
    setState("tabs", []);
    setState("activeId", null);
  }

  // ── 保存 ──────────────────────────────────────────────────────────

  async function pickSaveTarget(tab: TabState, saveAs: boolean): Promise<string | null> {
    let target = tab.path;
    if (!target || saveAs) {
      const picked = await saveDialog({
        title: "保存文档",
        defaultPath:
          tab.path ??
          (tab.kind === "textpack" || collectCacheNames(tab.content).length > 0
            ? "未命名.textpack"
            : "未命名.md"),
        filters: [
          { name: "Markdown", extensions: ["md", "markdown"] },
          { name: "TextPack", extensions: ["textpack"] },
        ],
      });
      if (!picked) return null;
      target = picked;
      if (!/\.(md|markdown|textpack)$/i.test(target)) {
        target += tab.kind === "textpack" ? ".textpack" : ".md";
      }
    }
    return target;
  }

  async function saveTab(id: string, saveAs = false): Promise<boolean> {
    const tab = state.tabs.find((item) => item.id === id);
    if (!tab) return false;
    let target = await pickSaveTarget(tab, saveAs);
    if (!target) return false;

    let kind: "md" | "textpack" = /\.textpack$/i.test(target) ? "textpack" : "md";
    let content = tab.content;

    // TextPack 要能离线带走，先把正文里还挂着的外链图片下载进缓存
    if (kind === "textpack") {
      // 本地文件图片也要收进缓存，否则打包里只有相对路径
      const absorbed = await absorbLocalImages(content, tab.path ?? "");
      content = absorbed.content;
      if (absorbed.missing.length > 0) {
        const first = absorbed.missing[0];
        const left = absorbed.missing.length;
        notify(`有 ${left} 张本地图片没能读进来：${first.path}（${first.reason}）`);
      }

      const pending = remoteUrlsOf(content).length;
      if (pending > 0) {
        notify(`正在下载 ${pending} 张外链图片…`);
        const failed = await pullRemoteImages(id, true);
        const latest = state.tabs.find((item) => item.id === id);
        content = latest?.content ?? content;
        if (failed > 0) {
          const left = remoteUrlsOf(content).length;
          const choice = await ask(
            "仍有外链图片",
            `还有 ${left} 张外链图片没下载成功。TextPack 里它们只会留下网络地址，离线打开会显示不出来。`,
            [
              { label: "仍然保存", value: "save" },
              { label: "取消", value: "cancel" },
            ],
          );
          if (choice !== "save") return false;
        }
      }
    }

    // 引用了本地图片/附件时，纯 md 带不走资源，统一收进 textpack
    if (kind === "md") {
      const assets = collectCacheNames(content).length;
      if (assets > 0) {
        const choice = await ask(
          "保存为 TextPack",
          `${baseName(target)} 引用了 ${assets} 个本地图片/附件。纯 .md 只写文本，换台机器图片会丢；TextPack 会把资源一起打包。`,
          [
            { label: "保存为 .textpack", value: "pack" },
            { label: "仍然只存 .md", value: "md" },
            { label: "取消", value: "cancel" },
          ],
        );
        if (choice === "cancel") return false;
        if (choice === "pack") {
          target = target.replace(/\.md$/i, "") + ".textpack";
          kind = "textpack";
        }
      }
    }
    setSaving(true);
    try {
      if (kind === "md") {
        await api.saveText(target, content);
      } else {
        const packed = await api.packTextpack(
          target,
          content,
          buildPackItems(tab, content),
        );
        notify(
          packed.resources > 0
            ? `textpack 已保存（${packed.resources} 个资源）`
            : "textpack 已保存（无图片/附件）",
        );
      }
    } catch (err) {
      setSaving(false);
      await ask("保存失败", String(err), [{ label: "知道了", value: "ok" }]);
      return false;
    }
    setSaving(false);

    const index = state.tabs.findIndex((item) => item.id === id);
    const wasUnsaved = !tab.path;
    if (index >= 0) {
      // content 可能因为刚下载外链图片而变过，落盘后以它为准
      setState("tabs", index, { path: target, kind, saved: content, content });
    }
    if (wasUnsaved || saveAs) {
      void api.watchFile(target).catch(() => {});
      setState("rootDir", dirName(target));
      setDirTick((n) => n + 1);
    }
    const updated = state.tabs.find((item) => item.id === id);
    if (updated) publishRefsFor(updated);
    if (kind === "md") notify("已保存到磁盘");
    return true;
  }

  // ── 自动保存（普通 md 3s / textpack 10s 防抖） ────────────────────

  const lastEdit = new Map<string, number>();
  const busySaving = new Set<string>();

  async function autoSaveTick() {
    for (const tab of state.tabs) {
      if (!tab.path) continue;
      if (tab.content === tab.saved) continue;
      if (busySaving.has(tab.id)) continue;
      const idle = Date.now() - (lastEdit.get(tab.id) ?? 0);
      const limit = tab.kind === "textpack" ? 10000 : 3000;
      if (idle < limit) continue;

      busySaving.add(tab.id);
      try {
        if (tab.kind === "md") {
          await api.saveText(tab.path, tab.content);
        } else {
          await api.packTextpack(tab.path, tab.content, buildPackItems(tab, tab.content));
        }
        const index = state.tabs.findIndex((item) => item.id === tab.id);
        if (index >= 0) setState("tabs", index, "saved", tab.content);
      } catch (err) {
        notify(`自动保存失败：${String(err)}`);
        lastEdit.set(tab.id, Date.now() + 5000);
      } finally {
        busySaving.delete(tab.id);
      }
    }
  }

  // ── 内容变化 / 引用登记 / 网络图片落盘 ────────────────────────────

  const refsTimers = new Map<string, number>();
  const remoteTimers = new Map<string, number>();
  const remoteSeen = new Map<string, string>();

  function publishRefsFor(tab: TabState) {
    if (!tab.path) return;
    void api.publishRefs(tab.path, collectCacheNames(tab.content)).catch(() => {});
  }

  function scheduleRefs(tabId: string) {
    window.clearTimeout(refsTimers.get(tabId));
    refsTimers.set(
      tabId,
      window.setTimeout(() => {
        const tab = state.tabs.find((item) => item.id === tabId);
        if (tab) publishRefsFor(tab);
      }, 600),
    );
  }

  function handleContent(id: string, value: string) {
    setState("tabs", (tab) => tab.id === id, "content", value);
    lastEdit.set(id, Date.now());
    scheduleRefs(id);
    window.clearTimeout(remoteTimers.get(id));
    remoteTimers.set(
      id,
      window.setTimeout(() => {
        void pullRemoteImages(id);
        const tab = state.tabs.find((item) => item.id === id);
        if (tab) void loadLocalImages(id, tab.path ?? "", tab.content);
      }, 500),
    );
  }

  /** 把正文里指向本地文件的图片换进全局缓存，textpack 才能把它们打进 assets */
  async function absorbLocalImages(
    content: string,
    docPath: string,
  ): Promise<{ content: string; missing: { path: string; reason: string }[] }> {
    const srcs = localSrcsOf(content);
    if (srcs.length === 0) return { content, missing: [] };
    const results = await api.loadLocalImages(docPath, srcs).catch(() => []);
    let next = content;
    const missing: { path: string; reason: string }[] = [];
    for (const src of srcs) {
      const hit = results.find((item) => item.src === src);
      if (!hit || hit.error || !hit.data) {
        missing.push({ path: hit?.path || src, reason: hit?.error || "读取失败" });
        continue;
      }
      const ext = (hit.path.split(".").pop() || "png").toLowerCase();
      try {
        const entry = await api.storeImageBase64(hit.data, ext);
        next = replaceImageSrc(next, src, `tp-cache://${entry.name}`);
      } catch (err) {
        missing.push({ path: hit.path, reason: String(err) });
      }
    }
    return { content: next, missing };
  }

  function replaceImageSrc(content: string, src: string, replacement: string): string {
    const variants = [src, src.replace(/\\/g, "/"), encodeURI(src)];
    let next = content;
    for (const variant of variants) {
      if (!variant) continue;
      const escaped = variant.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      next = next.replace(
        new RegExp(`!\\[[^\\]]*\\]\\(\\s*<?${escaped}>?\\s*\\)`, "g"),
        (match) => match.replace(variant, replacement),
      );
      next = next.replace(
        new RegExp(`<img[^>]*\\bsrc=["']${escaped}["'][^>]*>`, "gi"),
        (match) => match.replace(variant, replacement),
      );
    }
    return next;
  }

  function replaceRemote(content: string, url: string, replacement: string): string {
    // 协议相对地址（//cdn…）与完整地址都要能替换到
    const variants = [
      url,
      url.replace(/^https?:/i, ""),
      // HTML 里常见的 &amp; 转义写法
      url.replace(/&/g, "&amp;"),
    ];
    let next = content;
    for (const variant of variants) {
      if (!variant) continue;
      const escaped = variant.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      // markdown 图片：![alt](url) —— 只换 URL，保留 alt
      next = next.replace(
        new RegExp(`!\\[[^\\]]*\\]\\(\\s*<?${escaped}>?\\s*\\)`, "g"),
        (match) => match.replace(variant, replacement),
      );
      // HTML 图片：<img … src="url" …>
      next = next.replace(
        new RegExp(`<img[^>]*\\bsrc=["']${escaped}["'][^>]*>`, "gi"),
        (match) => match.replace(variant, replacement),
      );
    }
    return next;
  }

  function normalizeRemoteUrl(url: string): string {
    return url.startsWith("//") ? `https:${url}` : url;
  }

  /** 正文里的外链图片地址（markdown 语法 + <img src>） */
  function remoteUrlsOf(content: string): string[] {
    const urls = new Set<string>();
    for (const match of content.matchAll(
      /!\[[^\]]*\]\(\s*<?((?:https?:)?\/\/[^)\s>]+)>?/g,
    )) {
      urls.add(normalizeRemoteUrl(match[1]));
    }
    for (const match of content.matchAll(
      /<img[^>]+src=["']((?:https?:)?\/\/[^"']+)["']/gi,
    )) {
      urls.add(normalizeRemoteUrl(match[1]));
    }
    return [...urls];
  }

  /**
   * 把外链图片下载进全局缓存并把正文改成 tp-cache://。
   * force=true 时忽略「下载失败」的旧记录，用于用户点「重试下载」。
   * 返回仍未下载成功的张数。
   */
  async function pullRemoteImages(tabId: string, force = false): Promise<number> {
    const tab = state.tabs.find((item) => item.id === tabId);
    if (!tab) return 0;
    const urls = remoteUrlsOf(tab.content);
    let failed = 0;
    let downloaded = 0;
    let firstError = "";

    for (const url of urls) {
      const key = `${tabId}::${url}`;
      const seen = remoteSeen.get(key);
      if (seen === "done") continue;
      if (seen === "pending") continue;
      if (seen === "failed" && !force) {
        failed += 1;
        continue;
      }
      remoteSeen.set(key, "pending");
      try {
        const entry = await api.fetchRemoteImage(url);
        const index = state.tabs.findIndex((item) => item.id === tabId);
        if (index < 0) return failed;
        const latest = state.tabs[index]?.content ?? tab.content;
        setState("tabs", index, "content", replaceRemote(latest, url, `tp-cache://${entry.name}`));
        setState("tabs", index, "names", entry.name, `remote.${entry.ext}`);
        remoteSeen.set(key, "done");
        lastEdit.set(tabId, Date.now());
        downloaded += 1;
        clearRemoteError(url);
      } catch (err) {
        // 失败：保留原始 http 链接，预览里给可点重试的提示
        remoteSeen.set(key, "failed");
        failed += 1;
        if (!firstError) {
          let host = url;
          try {
            host = new URL(url).host;
          } catch {
            /* 保留原串 */
          }
          firstError = `${host}：${String(err)}`;
          setRemoteError(url, `${host}：${String(err)}`);
        }
      }
    }

    if (downloaded > 0) {
      notify(`已把 ${downloaded} 张外链图片下载到本地缓存`);
      scheduleRefs(tabId);
    }
    if (failed > 0 && firstError && force) {
      // 手动重试才把具体原因说出来，打开文档时只静默保留原链接
      notify(`外链图片下载失败 ${failed} 张 · ${firstError}`);
    }
    return failed;
  }

  /** 预览里点「重试下载」：清掉失败记录，重新拉一次 */
  async function retryRemoteImage(tabId: string, url: string) {
    remoteSeen.delete(`${tabId}::${url}`);
    // 成功/失败的提示都由 pullRemoteImages 负责，失败会带上具体原因
    await pullRemoteImages(tabId, true);
  }

  // ── 插图 ──────────────────────────────────────────────────────────

  function appendImageMarkup(tabIndex: number, entry: CacheEntry, fileName: string) {
    const alt = fileName.replace(/\.[^.]+$/, "") || "image";
    const markup = `![${alt}](tp-cache://${entry.name})`;
    setState("tabs", tabIndex, "names", entry.name, fileName);
    const tab = state.tabs[tabIndex];
    if (tab && tab.id === state.activeId && tab.view === "rich" && richEditor()) {
      richEditor()!.insertMarkdown(markup);
    } else if (tab && tab.id === state.activeId && tab.view === "source") {
      bridge.insertText(markup);
    } else {
      setState("tabs", tabIndex, "content", (content: string) =>
        content + (content.length === 0 || content.endsWith("\n") ? "" : "\n") + markup + "\n",
      );
      lastEdit.set(state.tabs[tabIndex].id, Date.now());
    }
  }

  async function insertImageFromPath(path: string) {
    let index = state.tabs.findIndex((tab) => tab.id === state.activeId);
    if (index < 0) {
      newTab();
      index = state.tabs.findIndex((tab) => tab.id === state.activeId);
    }
    if (index < 0) return;
    try {
      const entry = await api.importImage(path);
      appendImageMarkup(index, entry, baseName(path));
    } catch (err) {
      notify(`插入图片失败：${String(err)}`);
    }
  }

  async function insertImageFromFile(file: File) {
    let index = state.tabs.findIndex((tab) => tab.id === state.activeId);
    if (index < 0) {
      newTab();
      index = state.tabs.findIndex((tab) => tab.id === state.activeId);
    }
    if (index < 0) return;
    try {
      const dataUrl = await readAsDataUrl(file);
      const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
      const ext = file.type.startsWith("image/") ? file.type.slice(6) : "png";
      const entry = await api.storeImageBase64(base64, ext === "jpeg" ? "jpg" : ext);
      appendImageMarkup(index, entry, file.name || `paste.${entry.ext}`);
    } catch (err) {
      notify(`插入图片失败：${String(err)}`);
    }
  }

  /** 从 data URL / 网络地址取图：先落盘进全局缓存，再插到光标处 */
  async function insertImageFromSource(src: string) {
    let index = state.tabs.findIndex((tab) => tab.id === state.activeId);
    if (index < 0) {
      newTab();
      index = state.tabs.findIndex((tab) => tab.id === state.activeId);
    }
    if (index < 0) return;
    try {
      if (src.startsWith("data:")) {
        const mime = /^data:([^;,]+)/.exec(src)?.[1] ?? "image/png";
        const ext = mime.split("/")[1] || "png";
        const base64 = src.slice(src.indexOf(",") + 1);
        const entry = await api.storeImageBase64(base64, ext === "jpeg" ? "jpg" : ext);
        appendImageMarkup(index, entry, `粘贴图片.${entry.ext}`);
      } else {
        const entry = await api.fetchRemoteImage(src);
        appendImageMarkup(index, entry, `网络图片.${entry.ext}`);
      }
    } catch (err) {
      notify(`图片未能落盘：${String(err)}`);
    }
  }

  function appendAttachmentMarkup(tabIndex: number, entry: CacheEntry, fileName: string) {
    const uuid = entry.name.split(".")[0];
    const markup = `[${fileName}](tp-attach://${uuid}/${fileName})`;
    setState("tabs", tabIndex, "names", entry.name, fileName);
    const tab = state.tabs[tabIndex];
    if (tab && tab.id === state.activeId && tab.view === "rich" && richEditor()) {
      richEditor()!.insertMarkdown(markup);
    } else if (tab && tab.id === state.activeId && tab.view === "source") {
      bridge.insertText(markup);
    } else {
      setState("tabs", tabIndex, "content", (content: string) =>
        content + (content.length === 0 || content.endsWith("\n") ? "" : "\n") + markup + "\n",
      );
      lastEdit.set(state.tabs[tabIndex].id, Date.now());
    }
  }

  async function insertAttachmentFromPath(path: string) {
    let index = state.tabs.findIndex((tab) => tab.id === state.activeId);
    if (index < 0) {
      newTab();
      index = state.tabs.findIndex((tab) => tab.id === state.activeId);
    }
    if (index < 0) return;
    try {
      const entry = await api.importAttachment(path);
      appendAttachmentMarkup(index, entry, baseName(path));
    } catch (err) {
      notify(`插入附件失败：${String(err)}`);
    }
  }

  const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp|svg|tiff?|ico|avif|heic|jfif)$/i;

  async function handleDroppedPaths(paths: string[]) {
    // .markdown 也是 Markdown，之前漏了它会被当成附件插进正文
    const docRe = /\.(md|markdown|textpack)$/i;
    const documents = paths.filter((path) => docRe.test(path));
    const others = paths.filter((path) => !docRe.test(path));
    for (const path of others) {
      if (IMAGE_EXT.test(path)) await insertImageFromPath(path);
      else await insertAttachmentFromPath(path);
    }
    for (const path of documents) {
      await openPath(path);
    }
  }

  // ── 外部变更 / 拖拽 / 快捷键 ──────────────────────────────────────

  const pendingChange = new Set<string>();

  async function reloadTab(id: string) {
    const tab = state.tabs.find((item) => item.id === id);
    if (!tab?.path) return;
    try {
      const doc = await api.readDoc(tab.path);
      const prepared = materialize(doc);
      const index = state.tabs.findIndex((item) => item.id === id);
      if (index < 0) return;
      setState("tabs", index, {
        content: prepared.content,
        saved: prepared.content,
        layout: prepared.layout,
        names: prepared.names,
      });
      notify("已从磁盘重载");
    } catch (err) {
      notify(`重载失败：${String(err)}`);
    }
  }

  const cleanups: Array<() => void> = [];
  /** 正在读盘打开的路径，挡住连点造成的重复打开 */
  const openingPaths = new Set<string>();

  onMount(() => {
    void (async () => {
      // 事件监听在浏览器演示壳里会直接 reject，单独包一层：
      // 别让「没有 Tauri 内核」把后面的开机流程一起打断。
      try {
        // 已有窗口时的第二次双击：单实例插件把路径送过来。
        // 先挂事件再取启动参数，两者之间的间隙不会漏掉路径（重复的 openPath 自己会去重）。
        const unlistenOpen = await listen<string[]>("open-files", async (event) => {
          for (const path of event.payload ?? []) await openPath(path);
        });
        cleanups.push(unlistenOpen);

        const unlistenChange = await listen<string>("doc-extern-changed", async (event) => {
          const path = event.payload;
          const tab = state.tabs.find((item) => item.path === path);
          if (!tab) return;
          if (pendingChange.has(path)) return;
          pendingChange.add(path);
          window.setTimeout(() => pendingChange.delete(path), 1000);

          const picked = await ask(
            "文件已被外部修改",
            `「${tab.path ? baseName(tab.path) : "文档"}」在磁盘上发生了变化。重载会丢弃当前未保存的修改。`,
            [
              { label: "忽略", value: "ignore" },
              { label: "重载", value: "reload", danger: true },
            ],
          );
          if (picked !== "reload") return;
          await reloadTab(tab.id);
        });
        cleanups.push(unlistenChange);

        const unlistenDrop = await getCurrentWebview().onDragDropEvent((event) => {
          if (event.payload.type === "drop") {
            void handleDroppedPaths(event.payload.paths);
          }
        });
        cleanups.push(unlistenDrop);
      } catch {
        /* 非 Tauri 环境（浏览器演示壳）：没有窗口事件可用 */
      }

      // 双击 .md / .textpack 打开的第一个实例：启动参数里的文件。
      // 读完再解除「开机相位」，界面不会先闪一下空态。
      try {
        const files = await api.takeLaunchFiles();
        for (const path of files) await openPath(path);
      } catch {
        /* 浏览器演示壳没有这个命令 */
      } finally {
        setBooting(false);
      }
    })();

    // Windows/WebView2 下，按下后轻微移动会启动 DOM 原生拖拽（拖文本/拖图片），
    // 拖拽状态会把鼠标接管：光标变拖拽形、点击全部失效、只有滚轮还能滚。
    // 文件拖入走 Tauri 的 onDragDropEvent，与 DOM 的 dragstart 无关，禁用不影响。
    const onDragStart = (event: DragEvent) => {
      event.preventDefault();
    };
    window.addEventListener("dragstart", onDragStart, true);
    cleanups.push(() => window.removeEventListener("dragstart", onDragStart, true));

    // 工具栏高亮：选区和光标位置耦合在编辑器内部，这里只在文档级"可能变了"时重读
    const bumpFormat = () => setFmtVersion((value) => value + 1);
    document.addEventListener("selectionchange", bumpFormat);
    window.addEventListener("keyup", bumpFormat);
    window.addEventListener("mouseup", bumpFormat);
    cleanups.push(() => {
      document.removeEventListener("selectionchange", bumpFormat);
      window.removeEventListener("keyup", bumpFormat);
      window.removeEventListener("mouseup", bumpFormat);
    });

    const interval = window.setInterval(() => void autoSaveTick(), 1000);
    cleanups.push(() => window.clearInterval(interval));

    const onKeyDown = (event: KeyboardEvent) => {
      const meta = event.ctrlKey || event.metaKey;
      if (!meta) return;
      if (event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (state.activeId) void saveTab(state.activeId, event.shiftKey);
      } else if (event.key.toLowerCase() === "n") {
        event.preventDefault();
        newTab();
      } else if (event.key.toLowerCase() === "o") {
        event.preventDefault();
        void pickFile();
      } else if (event.key.toLowerCase() === "w") {
        event.preventDefault();
        if (state.activeId) void closeTab(state.activeId);
      } else if (event.key === "=" || event.key === "+") {
        // Ctrl + =（也就是 Ctrl + +，不用按 Shift 更顺手）
        event.preventDefault();
        zoomFont(event.shiftKey ? 2 : 1);
      } else if (event.key === "-" || event.key === "_") {
        event.preventDefault();
        zoomFont(event.shiftKey ? -2 : -1);
      } else if (event.key === "0") {
        event.preventDefault();
        zoomFont(0);
      }
    };
    // capture 阶段：CodeMirror / ProseMirror 的 keymap 会先吃掉按键，
    // 缩放要走捕获才能保证在编辑区里按也生效
    window.addEventListener("keydown", onKeyDown, true);
    cleanups.push(() => window.removeEventListener("keydown", onKeyDown, true));

    // 粘贴位图（截图等）走窗口级兜底，编辑器内的粘贴由 CodeMirror 处理
    const onPaste = (event: ClipboardEvent) => {
      const data = event.clipboardData;
      if (!data) return;

      // 1) 剪贴板里直接是图片文件（截图、浏览器里右键复制图片）
      const files = data.files;
      const images = files && files.length > 0
        ? Array.from(files).filter((file) => file.type.startsWith("image/"))
        : [];
      if (images.length > 0) {
        event.preventDefault();
        for (const file of images) void insertImageFromFile(file);
        return;
      }

      // 2) 从网页复制来的图片：没有文字、只有 HTML，里面的图先落盘到缓存
      const target = event.target as HTMLElement | null;
      if (!target || !target.closest(".cm-host, .rich-scroll")) return;
      const html = data.getData("text/html");
      const text = data.getData("text/plain").trim();

      // 3) 往编辑模式里粘贴一段 markdown 图片语法：按图片处理，而不是当纯文本转义掉
      if (target.closest(".rich-scroll") && !html) {
        const mdImage = /^!\[[^\]]*\]\(\s*<?(data:[^)]+|https?:[^)]+|tp-cache:\/\/[^)]+)>?\s*\)$/.exec(text);
        if (mdImage) {
          event.preventDefault();
          const src = mdImage[1];
          if (src.startsWith("data:") || /^https?:/i.test(src)) {
            void insertImageFromSource(src);
          } else {
            richEditor()?.insertMarkdown(text);
          }
          return;
        }
      }

      if (!html || text.length > 0) return;
      const matched = /<img[^>]+src=["'](data:[^"']+|https?:[^"']+)["']/i.exec(html);
      if (!matched) return;
      event.preventDefault();
      void insertImageFromSource(matched[1]);
    };
    window.addEventListener("paste", onPaste, true);
    cleanups.push(() => window.removeEventListener("paste", onPaste, true));
  });

  onCleanup(() => {
    window.clearTimeout(toastTimer);
    cleanups.forEach((fn) => fn());
  });

  // ── 视图操作 ──────────────────────────────────────────────────────

  /** 当前视图下光标处的样式；编辑模式问 Milkdown，源码 / 双栏问 CodeMirror */
  function readFormat(): FormatState {
    fmtVersion();
    const tab = active();
    if (!tab) return EMPTY_FORMAT;
    let result = EMPTY_FORMAT;
    if (tab.view === "rich") {
      const rich = richEditor();
      result = rich ? rich.formatState() : EMPTY_FORMAT;
    } else {
      result = bridge.formatState();
    }
    return result;
  }

  /** 工具栏动作：执行完顺手重读一次高亮状态（不依赖 mouseup / selectionchange 的时机） */
  function barAction(id: string) {
    runAction(id);
    setFmtVersion((value) => value + 1);
  }

  /** 格式动作：源码 / 双栏交给 CodeMirror，预览编辑交给 Milkdown */
  function format(sourceFn: () => void, richFn: (rich: NonNullable<ReturnType<typeof richEditor>>) => void) {
    const tab = active();
    if (!tab) {
      notify("先新建或打开一个文档");
      return;
    }
    if (tab.view === "rich") {
      const rich = richEditor();
      if (rich) {
        richFn(rich);
        return;
      }
    }
    if (tab.view === "source" || tab.view === "split") {
      sourceFn();
      return;
    }
    setView("source");
    window.setTimeout(sourceFn, 140);
  }

  async function copySelection(cut: boolean) {
    const tab = active();
    if (!tab || tab.view === "rich") {
      notify("复制 / 剪切请在源码或双栏视图中进行");
      return;
    }
    const text = bridge.selectedText();
    if (!text) {
      notify("没有选中任何内容");
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      if (cut) bridge.replaceSelection("");
      notify(cut ? "已剪切" : "已复制");
    } catch {
      notify(`写入剪贴板失败，请改用 ${cut ? "Ctrl+X" : "Ctrl+C"}`);
    }
  }

  async function pasteClipboard() {
    const tab = active();
    if (!tab || tab.view !== "source") {
      notify("粘贴请在源码视图中进行");
      return;
    }
    try {
      const text = await navigator.clipboard.readText();
      bridge.replaceSelection(text);
      bridge.focus();
    } catch {
      notify("读取剪贴板失败，请改用 Ctrl+V");
    }
  }

  async function pickImage() {
    const picked = await openDialog({
      multiple: false,
      title: "插入图片",
      filters: [
        {
          name: "图片",
          extensions: ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "tif", "tiff", "ico", "avif"],
        },
      ],
    });
    if (typeof picked === "string") await insertImageFromPath(picked);
  }

  async function pickAttachment() {
    const picked = await openDialog({ multiple: false, title: "插入附件" });
    if (typeof picked !== "string") return;
    if (/\.(md|textpack)$/i.test(picked)) {
      notify("文档请用「打开」或拖拽，不会作为附件插入");
      return;
    }
    await insertAttachmentFromPath(picked);
  }

  function runAction(id: string) {
    switch (id) {
      case "file.new":
        newTab();
        break;
      case "file.open":
        void pickFile();
        break;
      case "file.save":
        if (state.activeId) void saveTab(state.activeId);
        break;
      case "file.saveas":
        if (state.activeId) void saveTab(state.activeId, true);
        break;
      case "file.close":
        if (state.activeId) void closeTab(state.activeId);
        break;
      case "edit.undo":
        if (active()?.view === "rich" && richEditor()) {
          richEditor()!.exec("undo");
          break;
        }
        bridge.undo();
        break;
      case "edit.redo":
        if (active()?.view === "rich" && richEditor()) {
          richEditor()!.exec("redo");
          break;
        }
        bridge.redo();
        break;
      case "edit.cut":
        if (active()?.view === "rich" && richEditor()) {
          richEditor()!.exec("cut");
          break;
        }
        void copySelection(true);
        break;
      case "edit.copy":
        if (active()?.view === "rich" && richEditor()) {
          richEditor()!.exec("copy");
          break;
        }
        void copySelection(false);
        break;
      case "edit.paste":
        if (active()?.view === "rich" && richEditor()) {
          richEditor()!.exec("paste");
          break;
        }
        void pasteClipboard();
        break;
      case "edit.selectall":
        if (active()?.view === "rich" && richEditor()) richEditor()!.selectAll();
        else bridge.selectAll();
        break;
      case "doc.search":
        if (active()?.view === "source") bridge.openSearch();
        else notify("文档内查找仅支持源码视图");
        break;
      case "insert.image":
        void pickImage();
        break;
      case "insert.attachment":
        void pickAttachment();
        break;
      case "fmt.bold":
        format(
          () => bridge.toggleWrap("**"),
          (rich) => rich.exec("bold"),
        );
        break;
      case "fmt.italic":
        format(
          () => bridge.toggleWrap("*"),
          (rich) => rich.exec("italic"),
        );
        break;
      case "fmt.strike":
        format(
          () => bridge.toggleWrap("~~"),
          (rich) => rich.toggleStrike(),
        );
        break;
      case "fmt.code":
        format(
          () => bridge.toggleWrap("`"),
          (rich) => rich.wrapCode(),
        );
        break;
      case "fmt.codeblock":
        format(
          () => bridge.codeBlock(),
          (rich) => rich.codeBlock(),
        );
        break;
      case "fmt.task":
        format(
          () => bridge.taskList(),
          (rich) => rich.toggleTask(),
        );
        break;
      case "fmt.quote":
        format(
          () => bridge.linePrefix("> "),
          (rich) => rich.formatBlock("blockquote"),
        );
        break;
      case "fmt.h1":
      case "fmt.h2":
      case "fmt.h3":
      case "fmt.h4":
      case "fmt.h5":
      case "fmt.h6": {
        const level = Number(id.split(".")[1].slice(1)) || 1;
        const tags = ["h1", "h2", "h3", "h4", "h5", "h6"] as const;
        const tag = tags[Math.min(6, Math.max(1, level)) - 1];
        format(
          () => bridge.linePrefix("#".repeat(level) + " "),
          (rich) => rich.formatBlock(tag),
        );
        break;
      }
      case "fmt.p":
        format(
          () => bridge.clearBlock(),
          (rich) => rich.formatBlock("p"),
        );
        break;
      case "fmt.ul":
        format(
          () => bridge.linePrefix("- "),
          (rich) => rich.toggleList("ul"),
        );
        break;
      case "fmt.ol":
        format(
          () => bridge.linePrefix("1. "),
          (rich) => rich.toggleList("ol"),
        );
        break;
      case "fmt.indent":
        format(
          () => bridge.indent(),
          (rich) => rich.indent("in"),
        );
        break;
      case "fmt.outdent":
        format(
          () => bridge.outdent(),
          (rich) => rich.indent("out"),
        );
        break;
      case "fmt.link":
        format(
          () => bridge.insertText("[](https://)"),
          (rich) => rich.makeLink(),
        );
        break;
      case "fmt.table": {
        const table =
          "| 列 1 | 列 2 | 列 3 |\n| --- | --- | --- |\n| 内容 | 内容 | 内容 |";
        format(
          () => bridge.insertBlock(table),
          (rich) => rich.insertMarkdown(table),
        );
        break;
      }
      case "fmt.hr":
        format(
          () => bridge.insertBlock("---"),
          (rich) => rich.insertMarkdown("---"),
        );
        break;
      case "view.source":
        setView("source");
        break;
      case "view.rich":
        setView("rich");
        break;
      case "view.split":
        setView("split");
        break;
      case "view.paper":
        setState("settings", "paper", (value: boolean) => !value);
        persistSettings(state.settings);
        break;
      case "view.paper.narrow":
      case "view.paper.std":
      case "view.paper.wide":
      case "view.paper.full": {
        const presets: Record<string, number> = { narrow: 680, std: 820, wide: 1040, full: 0 };
        setState("settings", "paperWidth", presets[id.split(".")[2]]);
        setState("settings", "paper", true);
        persistSettings(state.settings);
        break;
      }
      case "view.side.files":
        toggleSidebarPanel("tree");
        break;
      case "view.side.outline":
        toggleSidebarPanel("outline");
        break;
      case "view.side.hide":
        setSidebarPanel(null);
        break;
      case "theme.light":
      case "theme.orange":
      case "theme.green":
      case "theme.dark":
        updateSettings({ theme: id.split(".")[1] as ThemeId });
        break;
      case "app.settings":
        setShowSettings(true);
        break;
      case "app.cache":
        setShowCache(true);
        break;
      case "help.shortcuts":
        void ask(
          "快捷键",
          [
            "Ctrl+N 新建　Ctrl+O 打开　Ctrl+S 保存　Ctrl+Shift+S 另存为",
            "Ctrl+W 关闭标签　Ctrl+F 文档内查找",
            "Ctrl+Z 撤销　Ctrl+Y 重做　Ctrl+A 全选",
            "Ctrl+B 加粗　Ctrl+I 斜体",
            "编辑模式下 Ctrl+B 加粗、Ctrl+I 斜体、Ctrl+K 插入链接；Tab 缩进",
            "拖入图片即插入　拖入 .md/.textpack 在新标签打开",
          ].join("\n"),
          [{ label: "知道了", value: "ok" }],
        );
        break;
      case "help.about":
        void ask(
          "关于 hangboMD",
          [
            `hangboMD ${APP_VERSION}`,
            "轻量本地 Markdown 编辑器 · Tauri 2 + SolidJS",
            "支持 .md 与自定义 .textpack（标准 zip，可直接解压）",
            "图片与附件存放于全局永久缓存，textpack 保存时打包进包内。",
          ].join("\n"),
          [{ label: "知道了", value: "ok" }],
        );
        break;
      default:
        break;
    }
  }

  function resizeImage(tabId: string, src: string, width: number) {
    const index = state.tabs.findIndex((item) => item.id === tabId);
    if (index < 0) return;
    setState("tabs", index, "content", (content: string) => rewriteImageWidth(content, src, width));
    lastEdit.set(tabId, Date.now());
  }

  /** 拖动纸边改宽度：纸居中，所以边缘移动 1px 等于宽度变化 2px */
  function beginPaperResize(event: PointerEvent, side: "left" | "right") {
    if (!state.settings.paper || state.settings.paperWidth === 0) return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = state.settings.paperWidth || 820;
    const direction = side === "right" ? 2 : -2;

    const onMove = (moveEvent: PointerEvent) => {
      const next = Math.round(
        Math.min(1400, Math.max(520, startWidth + (moveEvent.clientX - startX) * direction)),
      );
      setState("settings", "paperWidth", next);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      document.body.classList.remove("resizing-paper");
      persistSettings(state.settings);
    };
    document.body.classList.add("resizing-paper");
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function resetPaperWidth() {
    setState("settings", "paperWidth", 820);
    persistSettings(state.settings);
  }

  /** 点图标切换面板；点已经激活的那个就折叠（Obsidian 的手感） */
  function toggleSidebarPanel(panel: SidebarPanel) {
    setSidebarPanel((current) => (current === panel ? null : panel));
    // 侧栏宽度变了，让 CodeMirror / Milkdown 重新量一次尺寸
    window.requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
  }

  function setView(view: ViewMode) {
    const tab = active();
    if (!tab) return;
    setState("tabs", (item) => item.id === tab.id, "view", view);
  }

  function jumpTo(item: OutlineItem) {
    const tab = active();
    if (!tab) return;
    if (tab.view === "source" || tab.view === "split") bridge.jumpToLine(item.line);
    else if (richEditor()) richEditor()!.jumpToHeading(item.text);
  }

  async function pickFile() {
    const picked = await openDialog({
      multiple: false,
      title: "打开 Markdown / TextPack",
      filters: [{ name: "Markdown / TextPack", extensions: ["md", "markdown", "textpack"] }],
    });
    if (typeof picked === "string") await openPath(picked);
  }

  /** 没权限时的统一引导：macOS 只认系统选择面板上的授权 */
  async function askPermission(dir: string) {
    const choice = await ask(
      "需要文件访问权限",
      `macOS 没有给 hangboMD 访问「${baseName(dir) || dir}」的权限，这里读不出任何文件。\n\n点「重新选择文件夹」，系统会重新弹出授权框（选中同一个文件夹即可）。\n如果系统已经不再弹框，请到「系统设置 → 隐私与安全性 → 文件与文件夹」里给 hangboMD 打开开关。`,
      [
        { label: "重新选择文件夹", value: "pick" },
        { label: "系统设置", value: "settings" },
        { label: "知道了", value: "ok" },
      ],
    );
    if (choice === "pick") await pickFolder();
    else if (choice === "settings") void api.openPrivacySettings().catch(() => {});
  }

  async function pickFolder() {
    const picked = await openDialog({ directory: true, multiple: false, title: "选择文件夹" });
    if (typeof picked !== "string") return;
    try {
      // 先真读一次：没权限当场说清楚，而不是给个空树
      await api.listDir(picked);
      setState("rootDir", picked);
      setDirTick((n) => n + 1);
    } catch (err) {
      if (isPermissionDenied(err)) {
        await askPermission(picked);
        return;
      }
      await ask("打开文件夹失败", cleanError(err), [{ label: "知道了", value: "ok" }]);
    }
  }

  /** Ctrl + = / - / 0：缩放当前的阅读字号（源码视图调源码，其余调预览/编辑） */
  const FONT_MIN = 10;
  const FONT_MAX = 48;
  function zoomFont(delta: number) {
    const tab = state.tabs.find((item) => item.id === state.activeId);
    const source = tab?.view === "source";
    const key = source ? "srcSize" : "prevSize";
    const base = Math.round(state.settings[key]);
    const next = delta === 0
      ? (source ? defaultSettings.srcSize : defaultSettings.prevSize)
      : Math.min(FONT_MAX, Math.max(FONT_MIN, base + delta));
    if (next === base && delta !== 0) {
      notify(`字号已到${next >= FONT_MAX ? "上限" : "下限"} ${next}px`);
      return;
    }
    updateSettings({ [key]: next } as Partial<Settings>);
    notify(`${source ? "源码" : "预览"}字号 ${next}px`);
  }

  function updateSettings(patch: Partial<Settings>) {
    setState("settings", patch);
    // 合并后再落盘：不要指望 store 代理在写入瞬间就能读出全部新字段
    persistSettings({ ...state.settings, ...patch });
  }

  const statusText = () => {
    const tab = active();
    if (!tab) return "";
    if (saving()) return "保存中…";
    if (!tab.path) return tab.content === tab.saved ? "未保存的新文档" : "有未保存的修改";
    return tab.content === tab.saved ? "已保存" : "未保存";
  };

  return (
    <div class="app" classList={{ paper: state.settings.paper }}>
      <TitleBar
        tabs={state.tabs}
        activeId={state.activeId}
        sidebarPanel={sidebarPanel()}
        view={active()?.view ?? null}
        canFormat={active() !== null}
        hasTab={active() !== null}
        groups={buildMenus(state.settings.paper, state.settings.paperWidth, state.settings.theme, sidebarPanel())}
        version={APP_VERSION}
        theme={state.settings.theme}
        onTheme={(theme) => updateSettings({ theme })}
        full={state.tabs.length >= MAX_TABS}
        onToggleSidebar={toggleSidebarPanel}
        onSelectTab={(id) => selectTab(id)}
        onCloseTab={(id) => void closeTab(id)}
        onCloseOthers={(id) => void closeOthers(id)}
        onCloseAll={() => void closeAll()}
        onNewTab={newTab}
        onView={setView}
        onAction={runAction}
      />
      <div class="app-body" classList={{ "no-sidebar": sidebarPanel() === null }}>
      <Show when={sidebarPanel()}>
        <Sidebar
          panel={sidebarPanel()!}
          onSwitchPanel={(panel) => {
            setSidebarPanel(panel);
            window.requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
          }}
          onSettings={() => runAction("app.settings")}
          onCollapse={() => setSidebarPanel(null)}
        rootDir={state.rootDir}
        tick={dirTick()}
        activePath={active()?.path ?? null}
        outline={outline()}
        onPickFolder={() => void pickFolder()}
        onOpenFile={(path) => void openPath(path)}
        onJump={jumpTo}
        />
      </Show>

      <main class="main">
        <Show when={active()}>
          <StyleBar format={readFormat} onAction={barAction} />
        </Show>
        <div class="editor-area">
          <Show
            when={active()}
            fallback={
              <Show when={!booting()} fallback={<div class="welcome welcome-boot" />}>
                <div class="welcome">
                  <div class="welcome-title">
                    hangboMD <span class="welcome-version">v{APP_VERSION}</span>
                  </div>
                  <div class="welcome-sub">轻量本地 Markdown 编辑器 · 支持 .md 与 .textpack</div>
                  <div class="welcome-actions">
                    <button class="btn primary" onClick={() => void pickFile()}>
                      打开文件
                    </button>
                    <button class="btn" onClick={newTab}>
                      新建文档
                    </button>
                  </div>
                  <div class="welcome-hint">
                    拖入 .md / .textpack 会在新标签打开；拖入图片会插入到当前文档。
                  </div>
                </div>
              </Show>
            }
          >
            {(tab) => (
              <>
                <Show when={tab().view === "source"}>
                  <SourceEditor
                    tabId={tab().id}
                    content={tab().content}
                    fontFamily={state.settings.srcFont}
                    fontSize={state.settings.srcSize}
                    lineHeight={state.settings.srcLine}
                    dark={isDark()}
                    onChange={(value) => handleContent(tab().id, value)}
                  />
                </Show>
                <Show when={tab().view === "split"}>
                  <SplitView
                    tabId={tab().id}
                    content={tab().content}
                    settings={state.settings}
                    dark={isDark()}
                    onChange={(value) => handleContent(tab().id, value)}
                    onNotify={notify}
                    onResizeImage={(src, width) => resizeImage(tab().id, src, width)}
                    onRetryImage={(url) => void retryRemoteImage(tab().id, url)}
                  />
                </Show>
                <Show when={tab().view === "rich"}>
                  <div
                    class="rich-stage"
                    classList={{ full: state.settings.paperWidth === 0 }}
                    style={{
                      "--tp-paper-w":
                        state.settings.paperWidth === 0
                          ? "100%"
                          : `${state.settings.paperWidth}px`,
                    }}
                  >
                    <div
                      class="paper-resize left"
                      title="拖动调整纸宽，双击恢复标准宽度"
                      onPointerDown={(event) => beginPaperResize(event, "left")}
                      onDblClick={resetPaperWidth}
                    />
                    <div
                      class="paper-resize right"
                      title="拖动调整纸宽，双击恢复标准宽度"
                      onPointerDown={(event) => beginPaperResize(event, "right")}
                      onDblClick={resetPaperWidth}
                    />
                  <RichEditor
                    tabId={tab().id}
                    content={tab().content}
                    settings={state.settings}
                    onChange={(value) => handleContent(tab().id, value)}
                    onNotify={notify}
                    onRetryImage={(url) => void retryRemoteImage(tab().id, url)}
                  />
                  </div>
                </Show>
              </>
            )}
          </Show>
        </div>

      </main>
      </div>

      <div class="statusbar">
          <span class="status-path" title={active()?.path ?? ""}>
            {active()?.path ?? "未命名文档"}
          </span>
          <span class="status-right">
            <Show when={active()?.view === "split"}>
              <span class="status-chip">双栏</span>
            </Show>
            <Show when={active()?.view === "rich"}>
              <span class="status-chip">富文本</span>
            </Show>
            <span class="status-text">{statusText()}</span>
            <span class="status-kind">{active()?.kind === "textpack" ? "TEXTPACK" : "MARKDOWN"}</span>
            <span class="status-tabs">
              {state.tabs.length}/{MAX_TABS}
            </span>
            <span class="status-ver" title="hangboMD 版本">v{APP_VERSION}</span>
          </span>
        </div>


      <Show when={modal()}>
        {(spec) => (
          <Modal
            title={spec().title}
            message={spec().message}
            buttons={spec().buttons}
            onSelect={answer}
          />
        )}
      </Show>

      <Show when={showSettings()}>
        <SettingsModal
          settings={state.settings}
          onChange={updateSettings}
          onClose={() => setShowSettings(false)}
        />
      </Show>

      <Show when={showCache()}>
        <CachePanel onClose={() => setShowCache(false)} onNotify={notify} />
      </Show>

      <Show when={toast()}>
        <div class="toast">{toast()}</div>
      </Show>
    </div>
  );
}

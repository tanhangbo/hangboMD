import { For, Show, createEffect, createSignal } from "solid-js";
import { createStore } from "solid-js/store";
import { api, cleanError, isPermissionDenied, type DirEntry } from "../lib/ipc";
import type { OutlineItem } from "../lib/outline";
import { baseName } from "../lib/textpack";

export type SidebarPanel = "tree" | "outline";

interface Props {
  panel: SidebarPanel;
  onSwitchPanel: (panel: SidebarPanel) => void;
  onCollapse: () => void;
  onSettings: () => void;
  rootDir: string | null;
  /** 每次切换文档时递增，用来强制重扫当前目录 */
  tick?: number;
  activePath: string | null;
  outline: OutlineItem[];
  onPickFolder: () => void;
  onOpenFile: (path: string) => void;
  onJump: (item: OutlineItem) => void;
}

function isDocument(name: string): boolean {
  return /\.(md|markdown|textpack)$/i.test(name);
}

/** 侧栏小图标：一律 1.4px 单色描边，跟 macOS 的 SF 线条一致 */
const Chevron = (props: { open: boolean }) => (
  <svg class="tree-svg" viewBox="0 0 16 16" width="13" height="13" fill="none"
    stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
    <path d={props.open ? "M4 6.4 8 10.2 12 6.4" : "M6.4 4 10.2 8 6.4 12"} />
  </svg>
);

const FolderIcon = (props: { open?: boolean }) => (
  <svg class="tree-svg" viewBox="0 0 16 16" width="15" height="15" fill="none"
    stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">
    <path d="M2 12.6V3.8a1 1 0 0 1 1-1h3.1l1.2 1.5h4.7a1 1 0 0 1 1 1v7.3a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1Z" />
  </svg>
);

const DocIcon = (props: { pack?: boolean }) => (
  <svg class="tree-svg" viewBox="0 0 16 16" width="15" height="15" fill="none"
    stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">
    <Show when={props.pack} fallback={
      <>
        <path d="M3.4 2.6h5.2l3.6 3.6v7.2H3.4z" />
        <path d="M8.4 2.8v3.4h3.4" />
        <path d="M5.4 9h4.2M5.4 11h2.8" opacity=".7" />
      </>
    }>
      <>
        <rect x="2.8" y="3" width="10.4" height="10" rx="1.4" />
        <path d="M2.8 6.2h10.4M8 6.2v6.8" opacity=".7" />
      </>
    </Show>
  </svg>
);

export default function Sidebar(props: Props) {
  const [open, setOpen] = createSignal<Record<string, boolean>>({});
  const [children, setChildren] = createStore<Record<string, DirEntry[]>>({});
  const [error, setError] = createSignal<string | null>(null);
  /** 每个目录独立的读取错误：子文件夹没权限时不能再静默显示成“空目录” */
  const [dirErrors, setDirErrors] = createSignal<Record<string, string>>({});
  const dirError = (path: string) => dirErrors()[path];

  const denied = () => error() !== null && isPermissionDenied(error());

  async function load(path: string) {
    try {
      const list = await api.listDir(path);
      if (path === props.rootDir) setError(null);
      setDirErrors((prev) => {
        if (!prev[path]) return prev;
        const next = { ...prev };
        delete next[path];
        return next;
      });
      setChildren(
        path,
        (list as DirEntry[]).filter((entry) => entry.dir || isDocument(entry.name)),
      );
    } catch (err) {
      setChildren(path, []);
      setDirErrors((prev) => ({ ...prev, [path]: String(err) }));
      if (path === props.rootDir) setError(String(err));
    }
  }

  function refresh() {
    if (!props.rootDir) return;
    void load(props.rootDir);
  }

  createEffect(() => {
    // 读一下 tick：切标签时即使目录没变也重扫一遍
    const tick = props.tick ?? 0;
    const root = props.rootDir;
    if (!root) {
      setError(null);
      return;
    }
    void tick;
    void load(root);
    setOpen((prev) => ({ ...prev, [root]: true }));
  });

  function toggle(path: string) {
    if (open()[path]) {
      setOpen((prev) => ({ ...prev, [path]: false }));
      return;
    }
    void load(path);
    setOpen((prev) => ({ ...prev, [path]: true }));
  }

  function Node(nodeProps: { entry: DirEntry; depth: number }) {
    const entry = nodeProps.entry;
    return (
      <>
        <div
          class="tree-row"
          classList={{
            "tree-dir": entry.dir,
            active: !entry.dir && entry.path === props.activePath,
          }}
          style={{ "padding-left": `${8 + nodeProps.depth * 14}px` }}
          onClick={() => {
            if (entry.dir) toggle(entry.path);
            else props.onOpenFile(entry.path);
          }}
          title={entry.path}
        >
          <span class="tree-icon" classList={{ dir: entry.dir, open: entry.dir && !!open()[entry.path] }}>
            {entry.dir ? <Chevron open={!!open()[entry.path]} /> : <DocIcon pack={entry.name.endsWith(".textpack")} />}
          </span>
          <span class="tree-name">{entry.name}</span>
        </div>
        <Show when={entry.dir && open()[entry.path]}>
          <Show when={dirError(entry.path)}>
            {(message) => (
              <div
                class="tree-error"
                classList={{ perm: isPermissionDenied(message()) }}
                style={{ "padding-left": `${8 + (nodeProps.depth + 1) * 14}px` }}
                onClick={() => { void load(entry.path); }}
                title={message()}
              >
                {isPermissionDenied(message())
                  ? "没有访问权限 · 点此重试"
                  : `读取失败 · 点此重试：${cleanError(message()).slice(0, 60)}`}
              </div>
            )}
          </Show>
          <Show when={children[entry.path] && !dirError(entry.path) && children[entry.path].length === 0}>
            <div
              class="tree-error empty"
              style={{ "padding-left": `${8 + (nodeProps.depth + 1) * 14}px` }}
            >空文件夹</div>
          </Show>
          <For each={children[entry.path] ?? []}>
            {(child) => <Node entry={child} depth={nodeProps.depth + 1} />}
          </For>
        </Show>
      </>
    );
  }

  const isTree = () => props.panel === "tree";

  return (
    <aside class="sidebar">
      <div class="panel-head">
        <div class="sb-tabs">
          <button
            class="sb-tab"
            classList={{ active: isTree() }}
            onClick={() => props.onSwitchPanel("tree")}
          >
            文件
          </button>
          <button
            class="sb-tab"
            classList={{ active: !isTree() }}
            onClick={() => props.onSwitchPanel("outline")}
          >
            大纲
            <Show when={props.outline.length > 0}>
              <span class="sb-count">{props.outline.length}</span>
            </Show>
          </button>
        </div>
        <button class="icon-btn collapse-btn" title="折叠侧栏" onClick={props.onCollapse}>
          <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
            <polyline points="9,3 4,8 9,13" fill="none" stroke="currentColor" stroke-width="1.2" />
          </svg>
        </button>
      </div>

      <Show when={isTree()}>
        <Show when={props.rootDir}>
          <div class="sb-recent">
            <div class="sb-recent-head">
              <span>最近打开的目录</span>
              <span class="sb-recent-tools">
                <button class="icon-btn" title="刷新目录" onClick={refresh}>⟳</button>
                <button class="icon-btn" title="选择文件夹" onClick={props.onPickFolder}>…</button>
              </span>
            </div>
            <div class="sb-recent-row" title={props.rootDir ?? ""}>
              <span class="tree-icon dir open"><FolderIcon open /></span>
              <span class="tree-name">{props.rootDir ? baseName(props.rootDir) : ""}</span>
            </div>
          </div>
        </Show>
        <div class="tree">
          <Show when={error()}>
            <div class="sb-error">
              <div class="sb-error-title">{denied() ? "没有访问权限" : "读取失败"}</div>
              <div class="sb-error-msg">
                {denied()
                  ? "macOS 没有给 hangboMD 打开这个文件夹的权限。重新选择一次文件夹，系统会弹出授权框。"
                  : cleanError(error())}
              </div>
              <Show when={denied()}>
                <button class="btn sb-error-btn" onClick={props.onPickFolder}>
                  重新选择文件夹
                </button>
              </Show>
            </div>
          </Show>
          <Show
            when={props.rootDir}
            fallback={<div class="empty-hint">打开文件后这里会自动显示所在文件夹</div>}
          >
            <Show
              when={(children[props.rootDir!] ?? []).length > 0}
              fallback={
                error() ? null : <div class="empty-hint">这个文件夹里没有 .md / .textpack</div>
              }
            >
              <For each={children[props.rootDir!] ?? []}>
                {(entry) => <Node entry={entry} depth={0} />}
              </For>
            </Show>
          </Show>
        </div>
      </Show>

      <Show when={!isTree()}>
        <div class="outline outline-full">
          <Show
            when={props.outline.length > 0}
            fallback={<div class="empty-hint">当前文档没有标题</div>}
          >
            <For each={props.outline}>
              {(item) => (
                <div
                  class="outline-row"
                  style={{ "padding-left": `${10 + (item.level - 1) * 12}px` }}
                  onClick={() => props.onJump(item)}
                  title={item.text}
                >
                  <span class="outline-level">H{item.level}</span>
                  <span class="outline-text">{item.text}</span>
                </div>
              )}
            </For>
          </Show>
        </div>
      </Show>
      <div class="sb-foot">
        <button class="icon-btn" title="设置" onClick={props.onSettings}>
          <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor"
            stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="8" cy="8" r="2.4" />
            <path d="M8 1.8v1.6M8 12.6v1.6M2.2 8h1.6M12.2 8h1.6M3.9 3.9l1.1 1.1M11 11l1.1 1.1M12.1 3.9 11 11M5 11 3.9 12.1" />
          </svg>
        </button>
        <span class="sb-foot-hint">{props.rootDir ? "本地文件夹" : "未选择目录"}</span>
      </div>
    </aside>
  );
}

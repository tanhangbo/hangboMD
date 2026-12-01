import { For, Show, createEffect, createSignal } from "solid-js";
import { createStore } from "solid-js/store";
import { api, type DirEntry } from "../lib/ipc";
import type { OutlineItem } from "../lib/outline";
import { baseName } from "../lib/textpack";

interface Props {
  rootDir: string | null;
  activePath: string | null;
  outline: OutlineItem[];
  onPickFolder: () => void;
  onOpenFile: (path: string) => void;
  onJump: (item: OutlineItem) => void;
}

function isDocument(name: string): boolean {
  return /\.(md|textpack)$/i.test(name);
}

export default function Sidebar(props: Props) {
  const [open, setOpen] = createSignal<Record<string, boolean>>({});
  const [children, setChildren] = createStore<Record<string, DirEntry[]>>({});

  async function load(path: string) {
    try {
      const list = await api.listDir(path);
      setChildren(
        path,
        list.filter((entry) => entry.dir || isDocument(entry.name)),
      );
    } catch {
      setChildren(path, []);
    }
  }

  function refresh() {
    if (!props.rootDir) return;
    void load(props.rootDir);
  }

  createEffect(() => {
    const root = props.rootDir;
    if (!root) return;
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
          <span class="tree-icon">
            {entry.dir ? (open()[entry.path] ? "▾" : "▸") : entry.name.endsWith(".textpack") ? "▣" : "▤"}
          </span>
          <span class="tree-name">{entry.name}</span>
        </div>
        <Show when={entry.dir && open()[entry.path]}>
          <For each={children[entry.path] ?? []}>
            {(child) => <Node entry={child} depth={nodeProps.depth + 1} />}
          </For>
        </Show>
      </>
    );
  }

  return (
    <aside class="sidebar">
      <div class="panel-head">
        <span class="panel-title" title={props.rootDir ?? ""}>
          {props.rootDir ? baseName(props.rootDir) : "文件夹"}
        </span>
        <span class="panel-actions">
          <button class="icon-btn" title="刷新目录" onClick={refresh}>
            ⟳
          </button>
          <button class="icon-btn" title="选择文件夹" onClick={props.onPickFolder}>
            …
          </button>
        </span>
      </div>

      <div class="tree">
        <Show
          when={props.rootDir}
          fallback={<div class="empty-hint">打开文件后这里会自动显示所在文件夹</div>}
        >
          <Show
            when={(children[props.rootDir!] ?? []).length > 0}
            fallback={<div class="empty-hint">这个文件夹里没有 .md / .textpack</div>}
          >
            <For each={children[props.rootDir!] ?? []}>
              {(entry) => <Node entry={entry} depth={0} />}
            </For>
          </Show>
        </Show>
      </div>

      <div class="panel-head outline-head">
        <span class="panel-title">大纲</span>
        <span class="panel-actions">
          <span class="count-badge">{props.outline.length}</span>
        </span>
      </div>

      <div class="outline">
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
    </aside>
  );
}

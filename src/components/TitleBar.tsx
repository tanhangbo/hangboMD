import { For, Show, createSignal, onCleanup, onMount } from "solid-js";
import { THEMES, type TabState, type ThemeId, type ViewMode } from "../stores/app";
import { baseName } from "../lib/textpack";
import type { MenuGroup } from "./MenuBar";
import MenuPanel from "./MenuPanel";
import FormatBar, { Btn, icons } from "./Toolbar";
import { winClose, winMinimize, winToggleMaximize } from "../lib/windowCtl";

interface Props {
  tabs: TabState[];
  activeId: string | null;
  sidebarPanel: "tree" | "outline" | null;
  view: ViewMode | null;
  canFormat: boolean;
  hasTab: boolean;
  groups: MenuGroup[];
  version: string;
  theme: ThemeId;
  onTheme: (theme: ThemeId) => void;
  full: boolean;
  onToggleSidebar: (panel: "tree" | "outline") => void;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onNewTab: () => void;
  onView: (view: ViewMode) => void;
  onAction: (id: string) => void;
}

const NavIcon = (props: { children: any }) => (
  <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor"
    stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
    {props.children}
  </svg>
);

export default function TitleBar(props: Props) {
  const [pop, setPop] = createSignal<null | "menu" | "format" | "more" | "theme">(null);

  const active = () => props.tabs.find((tab) => tab.id === props.activeId) ?? null;

  function titleOf(tab: TabState | null): string {
    if (!tab) return "欢迎使用 hangboMD";
    if (tab.path) return baseName(tab.path);
    return "未命名";
  }

  let onDown: ((event: MouseEvent) => void) | null = null;
  onMount(() => {
    onDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && target.closest(".titlebar")) return;
      setPop(null);
    };
    window.addEventListener("mousedown", onDown);
  });
  onCleanup(() => {
    if (onDown) window.removeEventListener("mousedown", onDown);
  });

  function toggle(which: "menu" | "format" | "more" | "theme") {
    setPop(pop() === which ? null : which);
  }

  const dirty = () => {
    const tab = active();
    return !!tab && tab.content !== tab.saved;
  };

  return (
    <div class="titlebar" data-tauri-drag-region>
      {/* 左：侧栏开关 + 主菜单 */}
      <div class="tb-nav">
        <button
          class="tbn"
          classList={{ on: props.sidebarPanel === "tree" }}
          title="文件列表"
          onClick={() => {
            setPop(null);
            props.onToggleSidebar("tree");
          }}
        >
          <NavIcon>
            <rect x="1.6" y="3" width="12.8" height="10" rx="1.2" />
            <path d="M1.6 6.2h12.8M5.2 6.2v6.8" />
          </NavIcon>
        </button>
        <button
          class="tbn"
          classList={{ on: props.sidebarPanel === "outline" }}
          title="大纲"
          onClick={() => {
            setPop(null);
            props.onToggleSidebar("outline");
          }}
        >
          <NavIcon>
            <path d="M2.2 3.4h11.6M4.4 7h9.4M6.4 10.6h7.4M2.2 14h11.6" opacity=".9" />
          </NavIcon>
        </button>

        <span class="tb-vline" />

        <button
          class="tbn"
          classList={{ on: pop() === "menu" }}
          title="主菜单"
          onClick={() => toggle("menu")}
        >
          <NavIcon>
            <path d="M3 4.4h10M3 8h10M3 11.6h10" />
          </NavIcon>
        </button>

        <Show when={pop() === "menu"}>
          <MenuPanel groups={props.groups} onAction={(id) => {
            setPop(null);
            props.onAction(id);
          }} version={props.version} />
        </Show>
      </div>

      {/* 中：标签列表（横向可滚动，空白处可拖窗口） */}
      <div class="titlebar-tabs" data-tauri-drag-region>
        <For each={props.tabs}>
          {(tab) => (
            <div
              class="tl-tab"
              classList={{ active: tab.id === props.activeId }}
              title={tab.path ?? "未保存的新文档"}
              onClick={() => props.onSelectTab(tab.id)}
            >
              <Show when={tab.kind === "textpack"}>
                <span class="tl-kind">TP</span>
              </Show>
              <span class="tl-name">{titleOf(tab)}</span>
              <Show when={tab.content !== tab.saved}>
                <span class="doc-dirty" title="有未保存的修改" />
              </Show>
              <button
                class="tl-close"
                title="关闭标签"
                onClick={(event) => {
                  event.stopPropagation();
                  props.onCloseTab(tab.id);
                }}
              >
                ✕
              </button>
            </div>
          )}
        </For>
        <button
          class="tl-new"
          classList={{ disabled: props.full }}
          title={props.full ? "已达 30 个标签上限" : "新建标签"}
          onClick={() => {
            if (!props.full) props.onNewTab();
          }}
        >
          ＋
        </button>
      </div>

      {/* 右：撤销重做 / 格式 / 视图 / 搜索 / 更多 / 窗口按钮 */}
      <div class="tb-tools">
        <Btn title="撤销 Ctrl+Z" icon={icons.undo} disabled={!props.hasTab}
          onClick={() => props.onAction("edit.undo")} />
        <Btn title="重做 Ctrl+Y" icon={icons.redo} disabled={!props.hasTab}
          onClick={() => props.onAction("edit.redo")} />

        <span class="tb-vline" />

        <button
          class="tbn"
          classList={{ on: pop() === "format" }}
          title="格式工具"
          disabled={!props.hasTab}
          onClick={() => toggle("format")}
        >
          <NavIcon>
            <path d="M2.6 12.6h10.8" opacity=".55" />
            <path d="m3.6 9.6 6.4-6.4 2.2 2.2-6.4 6.4-2.8.6z" opacity=".95" />
          </NavIcon>
        </button>

        <Show when={pop() === "format"}>
          <div class="tb-pop format-pop" onMouseDown={(event) => event.stopPropagation()}>
            <FormatBar
              hasTab={props.hasTab}
              canFormat={props.canFormat}
              onAction={(id) => {
                setPop(null);
                props.onAction(id);
              }}
            />
          </div>
        </Show>

        <div class="view-switch">
          <button
            class="view-btn"
            classList={{ active: props.view === "source" }}
            disabled={!props.hasTab}
            onClick={() => props.onView("source")}
          >
            源码
          </button>
          <button
            class="view-btn"
            classList={{ active: props.view === "split" }}
            disabled={!props.hasTab}
            onClick={() => props.onView("split")}
          >
            双栏
          </button>
          <button
            class="view-btn"
            classList={{ active: props.view === "rich" }}
            disabled={!props.hasTab}
            onClick={() => props.onView("rich")}
          >
            编辑
          </button>
        </div>

        <Btn title="查找 Ctrl+F" icon={icons.search} disabled={!props.hasTab}
          onClick={() => props.onAction("doc.search")} />

        <button
          class="tbn"
          classList={{ on: pop() === "theme" }}
          title="界面主题"
          onClick={() => toggle("theme")}
        >
          <NavIcon>
            <circle cx="8" cy="8" r="5.4" />
            <path d="M8 2.6v10.8" opacity=".55" />
            <circle cx="5.4" cy="5.6" r=".9" fill="currentColor" stroke="none" />
            <circle cx="10.6" cy="5.6" r=".9" fill="currentColor" stroke="none" />
            <circle cx="5.4" cy="10.4" r=".9" fill="currentColor" stroke="none" />
          </NavIcon>
        </button>

        <Show when={pop() === "theme"}>
          <div class="tb-pop theme-pop" onMouseDown={(event) => event.stopPropagation()}>
            <div class="theme-head">界面主题</div>
            <div class="theme-grid">
              <For each={THEMES}>
                {(item) => (
                  <button
                    class="theme-cell"
                    classList={{ active: props.theme === item.id }}
                    onClick={() => {
                      props.onTheme(item.id);
                      setPop(null);
                    }}
                  >
                    <span class="theme-swatch" style={{ background: item.swatch }} />
                    <span class="theme-label">{item.label}</span>
                    <Show when={props.theme === item.id}>
                      <span class="theme-tick">✓</span>
                    </Show>
                  </button>
                )}
              </For>
            </div>
            <div class="theme-foot">只换框架配色，正文跟随深浅</div>
          </div>
        </Show>

        <button
          class="tbn"
          classList={{ on: pop() === "more" }}
          title="更多"
          onClick={() => toggle("more")}
        >
          <NavIcon>
            <circle cx="3.2" cy="8" r="1.1" fill="currentColor" stroke="none" />
            <circle cx="8" cy="8" r="1.1" fill="currentColor" stroke="none" />
            <circle cx="12.8" cy="8" r="1.1" fill="currentColor" stroke="none" />
          </NavIcon>
        </button>

        <Show when={pop() === "more"}>
          <div class="tb-pop more-pop" onMouseDown={(event) => event.stopPropagation()}>
            <div class="more-row" onClick={() => { setPop(null); props.onAction("file.new"); }}>
              <span>新建</span><span class="more-key">Ctrl+N</span>
            </div>
            <div class="more-row" onClick={() => { setPop(null); props.onAction("file.open"); }}>
              <span>打开…</span><span class="more-key">Ctrl+O</span>
            </div>
            <div class="more-row" onClick={() => { setPop(null); props.onAction("file.save"); }}>
              <span>保存</span><span class="more-key">Ctrl+S</span>
            </div>
            <div class="more-row" onClick={() => { setPop(null); props.onAction("file.saveas"); }}>
              <span>另存为…</span><span class="more-key">Ctrl+Shift+S</span>
            </div>
            <div class="more-sep" />
            <div class="more-row" onClick={() => { setPop(null); props.onAction("app.settings"); }}>
              <span>字体设置</span>
            </div>
            <div class="more-row" onClick={() => { setPop(null); props.onAction("app.cache"); }}>
              <span>资源缓存</span>
            </div>
            <div class="more-row" onClick={() => { setPop(null); props.onAction("help.shortcuts"); }}>
              <span>快捷键</span>
            </div>
            <div class="more-row" onClick={() => { setPop(null); props.onAction("help.about"); }}>
              <span>关于 hangboMD</span><span class="more-key">v{props.version}</span>
            </div>
          </div>
        </Show>

        <span class="tb-vline" />

        <div class="win-ctl">
          <button class="wc" title="最小化" onClick={() => void winMinimize()}>
            <svg viewBox="0 0 10 10" width="10" height="10">
              <path d="M2 5h6" stroke="currentColor" stroke-width="1" />
            </svg>
          </button>
          <button class="wc" title="最大化 / 还原" onClick={() => void winToggleMaximize()}>
            <svg viewBox="0 0 10 10" width="10" height="10">
              <rect x="2" y="2" width="6" height="6" fill="none" stroke="currentColor" stroke-width="1" />
            </svg>
          </button>
          <button class="wc close" title="关闭" onClick={() => void winClose()}>
            <svg viewBox="0 0 10 10" width="10" height="10">
              <path d="M2.4 2.4 7.6 7.6M7.6 2.4 2.4 7.6" stroke="currentColor" stroke-width="1" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}

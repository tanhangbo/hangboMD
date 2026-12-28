import { For, Show, createEffect, createSignal, onCleanup, onMount } from "solid-js";
import type { TabState, ThemeId, ViewMode } from "../stores/app";
import { baseName } from "../lib/textpack";
import type { MenuGroup } from "./MenuBar";
import MenuPanel from "./MenuPanel";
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
  onCloseOthers: (id: string) => void;
  onCloseAll: () => void;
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
  let tabBar: HTMLDivElement | undefined;

  /** 标签多到溢出时，切换文档要把当前标签滚进视野，否则点不到、看不见。
      滚动位置吸附到标签起点，避免停在两个标签中间露出半截字。 */
  function revealActive() {
    const bar = tabBar;
    if (!bar) return;
    const active = bar.querySelector<HTMLElement>(".tl-tab.active");
    if (!active) return;
    const br = bar.getBoundingClientRect();
    const r = active.getBoundingClientRect();
    if (r.left >= br.left - 1 && r.right <= br.right + 1) {
      syncOverflowHint();
      return;
    }
    const max = Math.max(0, bar.scrollWidth - bar.clientWidth);
    const startOf = (el: Element) =>
      el.getBoundingClientRect().left - br.left + bar.scrollLeft;
    let target = Math.min(max, Math.max(0, startOf(active)));
    for (const tab of bar.querySelectorAll(".tl-tab")) {
      const left = startOf(tab);
      if (Math.abs(left - target) < 30) target = Math.min(max, Math.max(0, left));
    }
    bar.scrollLeft = target;
    syncOverflowHint();
  }

  /** active 变了（切换 / 新建 / 关闭）就把当前标签滚进视野 */
  createEffect(() => {
    props.activeId;
    props.tabs.length;
    requestAnimationFrame(revealActive);
  });

  /** 溢出侧渐隐：滚到中间时不露出半截标签 */
  function syncOverflowHint() {
    const bar = tabBar;
    if (!bar) return;
    const has = bar.scrollWidth > bar.clientWidth + 1;
    bar.classList.toggle("overflow-left", has && bar.scrollLeft > 1);
    bar.classList.toggle("overflow-right", has && bar.scrollLeft + bar.clientWidth < bar.scrollWidth - 1);
  }

  /** 竖滚轮转横向，鼠标用户也能滑动标签条 */
  function onTabWheel(event: WheelEvent) {
    const bar = tabBar;
    if (!bar) return;
    if (bar.scrollWidth <= bar.clientWidth) return;
    if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    event.preventDefault();
    bar.scrollLeft += event.deltaY;
  }

  const [pop, setPop] = createSignal<null | "menu" | "format" | "more" | "theme" | "tabs">(null);
  // 标签总列表：按按钮实际位置 fixed 定位（贴右/贴左都自动夹回窗口内）
  const [tabsPos, setTabsPos] = createSignal<{ left: number; top: number } | null>(null);
  let listBtn!: HTMLButtonElement;
  // 标签右键菜单：按鼠标坐标 fixed 定位
  const [ctx, setCtx] = createSignal<{ x: number; y: number; tabId: string } | null>(null);

  const active = () => props.tabs.find((tab) => tab.id === props.activeId) ?? null;

  /**
   * 双击标题栏最大化。
   * 不依赖 DOM 的 dblclick：带 data-tauri-drag-region 的区域上，
   * mousedown 会进入原生拖拽循环，第二下点击常被吃掉，dblclick 就永远不来
   * （macOS 上表现成「双击两次才最大化」）。这里自己按按下时间判断双击，
   * 并且用一个时间戳去重，mouseup 产生的 dblclick 不会和它互相抵消。
   */
  let lastZoom = 0;
  function zoomToggle() {
    const now = Date.now();
    if (now - lastZoom < 400) return;
    lastZoom = now;
    void winToggleMaximize();
  }

  let lastDown = 0;
  let lastDownX = 0;
  let lastDownY = 0;

  /** 标题栏空白处的 mousedown：单击交给系统拖窗口，双击改成最大化 */
  function onTitleDown(event: MouseEvent) {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("button, .tl-tab, .tb-pop, .menu-panel, .ctx-menu, .tabs-pop")) return;
    const now = Date.now();
    const near = Math.abs(event.clientX - lastDownX) < 6 && Math.abs(event.clientY - lastDownY) < 6;
    const isDouble = event.detail >= 2 || (near && now - lastDown < 400);
    lastDown = now;
    lastDownX = event.clientX;
    lastDownY = event.clientY;
    if (!isDouble) return;
    event.preventDefault();
    zoomToggle();
  }

  function titleOf(tab: TabState | null): string {
    if (!tab) return "欢迎使用 hangboMD";
    if (tab.path) return baseName(tab.path);
    return "未命名";
  }

  let onDown: ((event: MouseEvent) => void) | null = null;
  onMount(() => {
    onDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.closest(".titlebar") || target.closest(".ctx-menu"))) return;
      setPop(null);
      setCtx(null);
    };
    window.addEventListener("mousedown", onDown);
  });
  onCleanup(() => {
    if (onDown) window.removeEventListener("mousedown", onDown);
  });

  function toggle(which: "menu" | "format" | "more" | "theme" | "tabs") {
    setPop(pop() === which ? null : which);
  }

  const dirty = () => {
    const tab = active();
    return !!tab && tab.content !== tab.saved;
  };

  return (
    <div class="titlebar" data-tauri-drag-region onMouseDown={onTitleDown}>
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
      <div
        class="titlebar-tabs"
        data-tauri-drag-region
        ref={tabBar}
        onWheel={onTabWheel}
        onScroll={syncOverflowHint}
      >
        <For each={props.tabs}>
          {(tab) => (
            <div
              class="tl-tab"
              classList={{ active: tab.id === props.activeId }}
              title={tab.path ?? "未保存的新文档"}
              onClick={() => props.onSelectTab(tab.id)}
              onContextMenu={(event) => {
                event.preventDefault();
                setPop(null);
                setCtx({ x: event.clientX, y: event.clientY, tabId: tab.id });
              }}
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
      </div>

      <div class="tab-tools">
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
        <button
          ref={listBtn}
          class="tbn tl-list"
          classList={{ on: pop() === "tabs" }}
          title="全部标签"
          onClick={() => {
            if (pop() === "tabs") {
              setPop(null);
              return;
            }
            const rect = listBtn.getBoundingClientRect();
            const panelWidth = 292;
            setTabsPos({
              left: Math.max(8, Math.min(rect.right - panelWidth, window.innerWidth - panelWidth - 8)),
              top: Math.min(rect.bottom + 6, window.innerHeight - 400),
            });
            setPop("tabs");
          }}
        >
          <NavIcon>
            <rect x="2.6" y="3" width="10.8" height="10" rx="1.6" opacity=".5" />
            <path d="M5 6.2h6M5 8h6M5 9.8h3.6" />
          </NavIcon>
        </button>

        <Show when={pop() === "tabs"}>
          <div
            class="tb-pop tabs-pop"
            style={{
              left: `${tabsPos()?.left ?? 8}px`,
              top: `${tabsPos()?.top ?? 38}px`,
            }}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div class="tabs-pop-head">
              <span>标签</span>
              <span class="tabs-pop-count">{props.tabs.length} / 30</span>
            </div>
            <div class="tabs-pop-list">
              <For each={props.tabs}>
                {(tab) => (
                  <div
                    class="tp-row"
                    classList={{ active: tab.id === props.activeId }}
                    onClick={() => {
                      props.onSelectTab(tab.id);
                      setPop(null);
                    }}
                  >
                    <Show when={tab.kind === "textpack"}>
                      <span class="tp-kind">TP</span>
                    </Show>
                    <span class="tp-name">{titleOf(tab)}</span>
                    <Show when={tab.content !== tab.saved}>
                      <span class="doc-dirty" title="有未保存的修改" />
                    </Show>
                    <button
                      class="tp-close"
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
            </div>
          </div>
        </Show>
      </div>

      {/* 拖拽留白：标签开到上限也始终留出一段能拖动窗口的空白，双击最大化 */}
      <div
        class="tb-drag"
        data-tauri-drag-region
        title="拖动可移动窗口，双击最大化"
        onDblClick={zoomToggle}
      />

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

      {/* 标签右键：关闭 / 关闭其他 / 关闭全部 */}
      <Show when={ctx()}>
        {(menu) => (
          <div
            class="ctx-menu"
            style={{
              left: `${Math.min(menu().x, window.innerWidth - 186)}px`,
              top: `${Math.min(menu().y, window.innerHeight - 148)}px`,
            }}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div
              class="ctx-row"
              onClick={() => {
                const id = menu().tabId;
                setCtx(null);
                props.onSelectTab(id);
              }}
            >
              切换到此标签
            </div>
            <div class="ctx-sep" />
            <div
              class="ctx-row"
              onClick={() => {
                const id = menu().tabId;
                setCtx(null);
                props.onCloseTab(id);
              }}
            >
              关闭
            </div>
            <div
              class="ctx-row"
              onClick={() => {
                const id = menu().tabId;
                setCtx(null);
                props.onCloseOthers(id);
              }}
            >
              关闭其他
            </div>
            <div
              class="ctx-row"
              onClick={() => {
                setCtx(null);
                props.onCloseAll();
              }}
            >
              关闭全部
            </div>
          </div>
        )}
      </Show>
    </div>
  );
}

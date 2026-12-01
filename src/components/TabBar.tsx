import { For, Show } from "solid-js";
import type { TabState } from "../stores/app";
import { baseName } from "../lib/textpack";

interface Props {
  tabs: TabState[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onNew: () => void;
  full: boolean;
}

export default function TabBar(props: Props) {
  function title(tab: TabState): string {
    if (tab.path) return baseName(tab.path);
    return "未命名";
  }

  return (
    <div class="tabbar">
      <div class="tab-list">
        <For each={props.tabs}>
          {(tab) => (
            <div
              class="tab"
              classList={{ active: tab.id === props.activeId }}
              onClick={() => props.onSelect(tab.id)}
              title={tab.path ?? "未保存的新文档"}
            >
              <Show when={tab.kind === "textpack"}>
                <span class="tab-kind">TP</span>
              </Show>
              <span class="tab-title">{title(tab)}</span>
              <Show when={tab.content !== tab.saved}>
                <span class="dirty-dot" title="有未保存的修改" />
              </Show>
              <button
                class="tab-close"
                title="关闭标签"
                onClick={(event) => {
                  event.stopPropagation();
                  props.onClose(tab.id);
                }}
              >
                ✕
              </button>
            </div>
          )}
        </For>
      </div>
      <button
        class="tab-new"
        classList={{ disabled: props.full }}
        title={props.full ? "已达 30 个标签上限" : "新建标签"}
        onClick={props.onNew}
      >
        ＋
      </button>
    </div>
  );
}

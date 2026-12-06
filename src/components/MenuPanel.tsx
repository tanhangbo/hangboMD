import { For, Show, createSignal } from "solid-js";
import type { MenuGroup } from "./MenuBar";

interface Props {
  groups: MenuGroup[];
  onAction: (id: string) => void;
  version: string;
}

/** 标题栏「☰」弹出的主菜单：一级菜单做成横向标签，子项列表按原菜单结构 */
export default function MenuPanel(props: Props) {
  const [group, setGroup] = createSignal(0);
  const current = () => props.groups[group()];

  return (
    <div class="menu-panel" onMouseDown={(event) => event.stopPropagation()}>
      <div class="mp-tabs">
        <For each={props.groups}>
          {(item, index) => (
            <button
              class="mp-tab"
              classList={{ active: group() === index() }}
              onClick={() => setGroup(index())}
            >
              {item.label}
            </button>
          )}
        </For>
      </div>
      <div class="mp-body">
        <For each={current()?.entries ?? []}>
          {(entry) =>
            entry.separator ? (
              <div class="mp-sep" />
            ) : (
              <button
                class="mp-item"
                classList={{ checked: entry.checked === true, disabled: entry.disabled === true }}
                onClick={() => {
                  if (entry.disabled) return;
                  if (entry.id) props.onAction(entry.id);
                }}
              >
                <span class="mp-check">{entry.checked ? "✓" : ""}</span>
                <span class="mp-label">{entry.label}</span>
                <Show when={entry.shortcut}>
                  <span class="mp-key">{entry.shortcut}</span>
                </Show>
              </button>
            )
          }
        </For>
      </div>
      <div class="mp-foot">
        <span class="mp-brand">hangboMD</span>
        <span class="mp-ver">v{props.version}</span>
      </div>
    </div>
  );
}

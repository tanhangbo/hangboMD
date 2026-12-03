import { For, Show, createSignal, onCleanup, onMount } from "solid-js";

export interface MenuEntry {
  id?: string;
  label?: string;
  shortcut?: string;
  separator?: boolean;
  disabled?: boolean;
  /** 复选类菜单项（如「纸张视图」），true 时左侧显示对勾 */
  checked?: boolean;
}

export interface MenuGroup {
  label: string;
  /** Alt+ 助记键，如 "f" 对应 Alt+F */
  mnemonic?: string;
  entries: MenuEntry[];
}

interface Props {
  groups: MenuGroup[];
  /** 菜单是否可用（无文档时部分项仍可用，由外层过滤） */
  onAction: (id: string) => void;
}

export default function MenuBar(props: Props) {
  const [open, setOpen] = createSignal<number | null>(null);

  function close() {
    setOpen(null);
  }

  function fire(id?: string) {
    close();
    if (id) props.onAction(id);
  }

  let onDown: ((event: MouseEvent) => void) | null = null;
  let onKey: ((event: KeyboardEvent) => void) | null = null;

  onMount(() => {
    onDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && target.closest(".menubar")) return;
      close();
    };
    onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
      // Alt + 助记键打开对应菜单（Windows 习惯）
      if (event.altKey && !event.ctrlKey && !event.metaKey && event.key.length === 1) {
        const index = props.groups.findIndex(
          (group) => group.mnemonic === event.key.toLowerCase(),
        );
        if (index >= 0) {
          event.preventDefault();
          setOpen(index);
        }
      }
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
  });

  onCleanup(() => {
    if (onDown) window.removeEventListener("mousedown", onDown);
    if (onKey) window.removeEventListener("keydown", onKey);
  });

  return (
    <div class="menubar">
      <For each={props.groups}>
        {(group, index) => (
          <div class="menu-root">
            <button
              class="menu-title"
              classList={{ open: open() === index() }}
              onMouseEnter={() => {
                if (open() !== null) setOpen(index());
              }}
              onClick={() => setOpen(open() === index() ? null : index())}
            >
              {group.label}
            </button>
            <Show when={open() === index()}>
              <div class="menu-pop">
                <For each={group.entries}>
                  {(entry) =>
                    entry.separator ? (
                      <div class="menu-sep" />
                    ) : (
                      <button
                        class="menu-item"
                        classList={{ checked: entry.checked === true }}
                        onClick={() => fire(entry.id)}
                      >
                        <span class="menu-check">{entry.checked ? "✓" : ""}</span>
                        <span class="menu-label">{entry.label}</span>
                        <Show when={entry.shortcut}>
                          <span class="menu-key">{entry.shortcut}</span>
                        </Show>
                      </button>
                    )
                  }
                </For>
              </div>
            </Show>
          </div>
        )}
      </For>
    </div>
  );
}

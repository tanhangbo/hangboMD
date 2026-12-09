import { createEffect, createSignal } from "solid-js";
import type { Settings } from "../stores/app";
import { defaultSettings } from "../stores/app";

interface Props {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  onClose: () => void;
}

/**
 * 输入框一律用本地草稿驱动（value 绑草稿，不绑 store）：
 * 之前 value 直接绑 store，每敲一个键 store 就回写一次并把光标打回原位，
 * 在 macOS 的中文输入法里更明显 —— 表现就是「字体改不了」。
 * 现在草稿随手改，变更同时推给上层让预览实时更新，只有外部重置才回灌草稿。
 */
export default function SettingsModal(props: Props) {
  const [draft, setDraft] = createSignal<Settings>({ ...props.settings });

  const edit = (patch: Partial<Settings>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
    props.onChange(patch);
  };

  // 只跟随「外部把设置整体换掉」的情况（恢复默认、快捷键缩放），
  // 普通逐键更新时 draft 与 store 本来就一致，回灌也不会动光标。
  createEffect(() => {
    const incoming = props.settings;
    const local = draft();
    if (
      incoming.srcFont !== local.srcFont ||
      incoming.srcSize !== local.srcSize ||
      incoming.srcLine !== local.srcLine ||
      incoming.prevFont !== local.prevFont ||
      incoming.prevSize !== local.prevSize ||
      incoming.prevLine !== local.prevLine
    ) {
      setDraft({ ...incoming });
    }
  });

  return (
    <div class="overlay">
      <div class="dialog settings-dialog">
        <div class="dialog-caption">
          <span class="dialog-caption-title">字体设置</span>
          <button class="caption-close" title="关闭" onClick={props.onClose}>
            ✕
          </button>
        </div>
        <div class="dialog-message">
          源码与预览的字体、字号、行高相互独立，修改后立即生效并自动保存。
          <br />
          快捷键 <b>Ctrl + =</b> 放大、<b>Ctrl + -</b> 缩小、<b>Ctrl + 0</b> 复位（源码视图调源码字号，其余调预览/编辑字号）。
        </div>

        <div class="settings-group">
          <div class="settings-group-title">源码视图</div>
          <label class="field">
            <span>字体</span>
            <input
              class="text-input"
              value={draft().srcFont}
              onInput={(event) => edit({ srcFont: event.currentTarget.value })}
            />
          </label>
          <div class="font-chips">
            <button class="font-chip" onClick={() => edit({ srcFont: defaultSettings.srcFont })}>
              等宽默认
            </button>
            <button
              class="font-chip"
              onClick={() => edit({ srcFont: '"JetBrains Mono", "SF Mono", Consolas, monospace' })}
            >
              JetBrains Mono
            </button>
            <button
              class="font-chip"
              onClick={() => edit({ srcFont: '"SF Mono", Menlo, Consolas, monospace' })}
            >
              SF Mono / Menlo
            </button>
          </div>
          <div class="field-row">
            <label class="field">
              <span>字号 (px)</span>
              <input
                class="text-input"
                type="number"
                min="10"
                max="48"
                value={draft().srcSize}
                onInput={(event) =>
                  edit({ srcSize: Number(event.currentTarget.value) || 14 })
                }
              />
            </label>
            <label class="field">
              <span>行高</span>
              <input
                class="text-input"
                type="number"
                step="0.05"
                min="1"
                max="3"
                value={draft().srcLine}
                onInput={(event) =>
                  edit({ srcLine: Number(event.currentTarget.value) || 1.65 })
                }
              />
            </label>
          </div>
        </div>

        <div class="settings-group">
          <div class="settings-group-title">预览 / 只读视图</div>
          <label class="field">
            <span>字体</span>
            <input
              class="text-input"
              value={draft().prevFont}
              onInput={(event) => edit({ prevFont: event.currentTarget.value })}
            />
          </label>
          <div class="font-chips">
            <button class="font-chip" onClick={() => edit({ prevFont: defaultSettings.prevFont })}>
              系统默认
            </button>
            <button
              class="font-chip"
              onClick={() => edit({ prevFont: '"PingFang SC", "Heiti SC", "Microsoft YaHei UI", sans-serif' })}
            >
              苹方 PingFang
            </button>
            <button
              class="font-chip"
              onClick={() => edit({ prevFont: '"Songti SC", "SimSun", "STSong", serif' })}
            >
              宋体 Songti
            </button>
            <button
              class="font-chip"
              onClick={() => edit({ prevFont: '"Noto Sans SC", "Source Han Sans SC", "PingFang SC", sans-serif' })}
            >
              思源黑体
            </button>
            <button
              class="font-chip"
              onClick={() => edit({ prevFont: '"Inter", "PingFang SC", sans-serif' })}
            >
              Inter
            </button>
            <button
              class="font-chip"
              onClick={() => edit({ prevFont: '"Kaiti SC", "STKaiti", "KaiTi", serif' })}
            >
              楷体 Kaiti
            </button>
          </div>
          <div class="field-row">
            <label class="field">
              <span>字号 (px)</span>
              <input
                class="text-input"
                type="number"
                min="10"
                max="48"
                value={draft().prevSize}
                onInput={(event) =>
                  edit({ prevSize: Number(event.currentTarget.value) || 17 })
                }
              />
            </label>
            <label class="field">
              <span>行高</span>
              <input
                class="text-input"
                type="number"
                step="0.05"
                min="1"
                max="3"
                value={draft().prevLine}
                onInput={(event) =>
                  edit({ prevLine: Number(event.currentTarget.value) || 1.72 })
                }
              />
            </label>
          </div>
        </div>

        <div class="dialog-actions">
          <button
            class="btn"
            onClick={() => {
              setDraft({ ...defaultSettings });
              props.onChange({ ...defaultSettings });
            }}
          >
            恢复默认
          </button>
          <button class="btn primary" onClick={props.onClose}>
            完成
          </button>
        </div>
      </div>
    </div>
  );
}

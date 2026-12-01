import type { Settings } from "../stores/app";
import { defaultSettings } from "../stores/app";

interface Props {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  onClose: () => void;
}

export default function SettingsModal(props: Props) {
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
        </div>

        <div class="settings-group">
          <div class="settings-group-title">源码视图</div>
          <label class="field">
            <span>字体</span>
            <input
              class="text-input"
              value={props.settings.srcFont}
              onInput={(event) => props.onChange({ srcFont: event.currentTarget.value })}
            />
          </label>
          <div class="field-row">
            <label class="field">
              <span>字号 (px)</span>
              <input
                class="text-input"
                type="number"
                min="10"
                max="40"
                value={props.settings.srcSize}
                onInput={(event) =>
                  props.onChange({ srcSize: Number(event.currentTarget.value) || 15 })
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
                value={props.settings.srcLine}
                onInput={(event) =>
                  props.onChange({ srcLine: Number(event.currentTarget.value) || 1.7 })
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
              value={props.settings.prevFont}
              onInput={(event) => props.onChange({ prevFont: event.currentTarget.value })}
            />
          </label>
          <div class="field-row">
            <label class="field">
              <span>字号 (px)</span>
              <input
                class="text-input"
                type="number"
                min="10"
                max="40"
                value={props.settings.prevSize}
                onInput={(event) =>
                  props.onChange({ prevSize: Number(event.currentTarget.value) || 16 })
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
                value={props.settings.prevLine}
                onInput={(event) =>
                  props.onChange({ prevLine: Number(event.currentTarget.value) || 1.75 })
                }
              />
            </label>
          </div>
        </div>

        <div class="dialog-actions">
          <button class="btn" onClick={() => props.onChange({ ...defaultSettings })}>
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

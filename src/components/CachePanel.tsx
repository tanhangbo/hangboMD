import { For, Show, createSignal, onMount } from "solid-js";
import { api, type CacheItem } from "../lib/ipc";

interface Props {
  onClose: () => void;
  onNotify: (message: string) => void;
}

function humanSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export default function CachePanel(props: Props) {
  const [items, setItems] = createSignal<CacheItem[]>([]);
  const [loading, setLoading] = createSignal(false);
  const [busy, setBusy] = createSignal(false);

  async function refresh() {
    setLoading(true);
    try {
      setItems(await api.cacheList());
    } catch (err) {
      props.onNotify(`读取缓存失败：${String(err)}`);
    } finally {
      setLoading(false);
    }
  }

  async function cleanOrphans() {
    setBusy(true);
    try {
      const result = await api.cleanOrphans();
      props.onNotify(
        `已清理 ${result.removed} 个孤立资源，释放 ${humanSize(result.freed)}，保留 ${result.kept} 个`,
      );
      await refresh();
    } catch (err) {
      props.onNotify(`清理失败：${String(err)}`);
    } finally {
      setBusy(false);
    }
  }

  onMount(() => void refresh());

  const total = () => items().reduce((sum, item) => sum + item.size, 0);
  const orphans = () => items().filter((item) => item.refs.length === 0).length;

  return (
    <div class="overlay">
      <div class="dialog cache-dialog">
        <div class="dialog-caption">
          <span class="dialog-caption-title">资源缓存</span>
          <button class="caption-close" title="关闭" onClick={props.onClose}>
            ✕
          </button>
        </div>
        <div class="dialog-message">
          图片与附件都存在全局永久缓存（uuid 命名）。这里只支持手动清理孤立资源，不会自动删除。
        </div>

        <div class="cache-stats">
          <span>共 {items().length} 个资源</span>
          <span>合计 {humanSize(total())}</span>
          <span>孤立 {orphans()} 个</span>
        </div>

        <div class="cache-table">
          <div class="cache-row cache-head">
            <span>资源</span>
            <span>大小</span>
            <span>被引用</span>
          </div>
          <Show when={!loading()} fallback={<div class="empty-hint">读取中…</div>}>
            <Show when={items().length > 0} fallback={<div class="empty-hint">缓存为空</div>}>
              <For each={items()}>
                {(item) => (
                  <div class="cache-row" classList={{ orphan: item.refs.length === 0 }}>
                    <span class="cache-name" title={item.name}>
                      {item.name}
                    </span>
                    <span>{humanSize(item.size)}</span>
                    <span class="cache-refs" title={item.refs.join("\n")}>
                      {item.refs.length > 0 ? item.refs.map((p) => p.split(/[\\/]/).pop()).join("、") : "无"}
                    </span>
                  </div>
                )}
              </For>
            </Show>
          </Show>
        </div>

        <div class="dialog-actions">
          <button class="btn" onClick={() => void refresh()} disabled={loading()}>
            刷新
          </button>
          <button class="btn danger" onClick={() => void cleanOrphans()} disabled={busy()}>
            清理孤立资源
          </button>
          <button class="btn primary" onClick={props.onClose}>
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}

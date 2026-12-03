/**
 * 图片上的两种交互：
 * 1) 单击图片 → 弹一个小黄条，显示它在本地的真实位置（缓存文件名 + 绝对路径）
 * 2) 拖右下角 → 改宽度，交给宿主写回 markdown（`<img width=…>`）
 */

export interface ImageToolsOptions {
  onResize?: (src: string, width: number) => void;
  resolvePath?: (cacheName: string) => Promise<string | null>;
}

const CORNER = 22; // 右下角热区，px

function cacheNameOf(src: string): string | null {
  const raw = src.startsWith("tp-cache://") ? src.slice("tp-cache://".length) : "";
  return raw || null;
}

export function attachImageTools(container: HTMLElement, options: ImageToolsOptions): () => void {
  const owner = container.ownerDocument;
  let bubble: HTMLElement | null = null;
  let bubbleTimer = 0;
  let drag: { img: HTMLImageElement; startX: number; startWidth: number; maxWidth: number } | null = null;

  const hideBubble = () => {
    window.clearTimeout(bubbleTimer);
    bubble?.remove();
    bubble = null;
  };

  const showBubble = (img: HTMLImageElement, rawSrc: string) => {
    hideBubble();
    const rect = img.getBoundingClientRect();
    const box = owner.createElement("div");
    box.className = "img-info-bubble";
    const cacheName = cacheNameOf(rawSrc);
    const localPath = img.dataset.localPath;

    const title = owner.createElement("div");
    title.className = "img-info-title";
    title.textContent = localPath
      ? "本地文件图片"
      : cacheName
        ? "本地缓存图片"
        : "外链图片（尚未落盘）";
    box.appendChild(title);

    // 绝对路径时路径本身就够用，不重复显示两行
    if (!(localPath && localPath === rawSrc)) {
      const name = owner.createElement("div");
      name.className = "img-info-line";
      name.textContent = cacheName ?? rawSrc;
      box.appendChild(name);
    }

    const path = owner.createElement("div");
    path.className = "img-info-path";
    path.textContent = localPath ?? "路径查询中…";
    box.appendChild(path);

    owner.body.appendChild(box);
    const width = Math.min(460, box.offsetWidth || 420);
    const height = box.offsetHeight || 60;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 10));
    const below = rect.bottom + 6;
    const fitsBelow = below + height + 8 <= window.innerHeight;
    box.style.left = `${left}px`;
    box.style.top = `${fitsBelow ? below : Math.max(8, rect.top - height - 6)}px`;

    if (localPath) {
      // 已经在本地磁盘上，不用再查
    } else if (cacheName && options.resolvePath) {
      void options
        .resolvePath(cacheName)
        .then((full) => {
          path.textContent = full ?? "（无法解析缓存路径）";
        })
        .catch(() => {
          path.textContent = "（无法解析缓存路径）";
        });
    } else {
      path.textContent = "拖入 / 粘贴后会自动下载到全局缓存";
    }

    bubble = box;
    bubbleTimer = window.setTimeout(hideBubble, 4200);
  };

  const onCaptureDown = (event: PointerEvent) => {
    const target = event.target as HTMLElement | null;
    const img = target?.closest?.("img") as HTMLImageElement | null;
    if (!img || !container.contains(img)) return;
    const rect = img.getBoundingClientRect();
    const nearCorner =
      event.clientX > rect.right - CORNER && event.clientY > rect.bottom - CORNER;
    if (!nearCorner) {
      hideBubble();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    drag = {
      img,
      startX: event.clientX,
      startWidth: rect.width,
      maxWidth: Math.max(160, container.clientWidth - 48),
    };
    img.style.cursor = "nwse-resize";
  };

  const onMove = (event: PointerEvent) => {
    if (!drag) return;
    event.preventDefault();
    const next = Math.round(
      Math.min(drag.maxWidth, Math.max(60, drag.startWidth + (event.clientX - drag.startX))),
    );
    drag.img.style.width = `${next}px`;
    drag.img.style.height = "auto";
  };

  const onUp = () => {
    if (!drag) return;
    const img = drag.img;
    const src = img.dataset.tpSrc ?? img.getAttribute("src") ?? "";
    const width = Math.round(img.getBoundingClientRect().width);
    drag = null;
    img.style.cursor = "";
    options.onResize?.(src, width);
  };

  const onHoverCursor = (event: PointerEvent) => {
    if (drag) return;
    const img = (event.target as HTMLElement | null)?.closest?.("img") as HTMLImageElement | null;
    if (!img || !container.contains(img)) return;
    const rect = img.getBoundingClientRect();
    const nearCorner =
      event.clientX > rect.right - CORNER && event.clientY > rect.bottom - CORNER;
    img.style.cursor = nearCorner ? "nwse-resize" : "";
  };

  const onClick = (event: MouseEvent) => {
    const img = (event.target as HTMLElement | null)?.closest?.("img") as HTMLImageElement | null;
    if (!img || !container.contains(img)) return;
    showBubble(img, img.dataset.tpSrc ?? img.getAttribute("src") ?? "");
  };

  container.addEventListener("pointerdown", onCaptureDown, true);
  container.addEventListener("pointermove", onHoverCursor, true);
  container.addEventListener("click", onClick);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);

  return () => {
    container.removeEventListener("pointerdown", onCaptureDown, true);
    container.removeEventListener("pointermove", onHoverCursor, true);
    container.removeEventListener("click", onClick);
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    hideBubble();
  };
}

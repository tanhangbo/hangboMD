import { createEffect, onCleanup, onMount } from "solid-js";
import { save } from "@tauri-apps/plugin-dialog";
import { api } from "../lib/ipc";
import { cacheUrl } from "../lib/cache";
import { attachImageTools } from "../lib/imageTools";
import { renderMarkdown } from "../lib/markdown";
import { slugify } from "../lib/outline";
import { attachmentCacheName } from "../lib/textpack";
import { bridge } from "../lib/bridge";
import type { Settings } from "../stores/app";

interface Props {
  content: string;
  settings: Settings;
  readonly: boolean;
  onNotify: (message: string) => void;
  onResizeImage?: (src: string, width: number) => void;
  onRetryImage?: (url: string) => void;
}

function failedImage(reason: string): HTMLElement {
  const box = document.createElement("div");
  box.className = "img-failed";
  box.textContent = `图片加载失败 · ${reason}`;
  return box;
}

/** 外链图片没下载成功时，不直接报错，给一张可点重试的占位卡 */
function remotePending(url: string, retry?: (url: string) => void): HTMLElement {
  const box = document.createElement("div");
  box.className = "img-failed img-remote";

  const text = document.createElement("span");
  const short = url.length > 72 ? `${url.slice(0, 72)}…` : url;
  text.textContent = `外链图片未落到本地：${short}`;
  box.appendChild(text);

  if (retry) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "img-retry";
    btn.textContent = "重试下载";
    btn.addEventListener("click", () => retry(url));
    box.appendChild(btn);
  }
  return box;
}

export default function Preview(props: Props) {
  let scrollEl!: HTMLDivElement;
  let bodyEl!: HTMLDivElement;
  let timer: number | undefined;
  let token = 0;

  function markFailed(img: HTMLImageElement, reason: string) {
    if (!img.parentNode) return;
    img.parentNode.replaceChild(failedImage(reason), img);
  }

  async function resolveImages(root: HTMLElement, myToken: number) {
    const images = Array.from(root.querySelectorAll("img"));
    await Promise.all(
      images.map(async (img) => {
        const src = img.getAttribute("src") ?? "";
        if (src.startsWith("tp-cache://")) {
          img.title = "该图片存放在 hangboMD 全局缓存，外部打开此 md 无法显示";
          const name = src.slice("tp-cache://".length);
          try {
            const url = await cacheUrl(name);
            if (myToken !== token) return;
            img.dataset.tpSrc = src;
            img.src = url;
          } catch {
            if (myToken === token) markFailed(img, `缓存缺少 ${name}`);
          }
        } else if (/^https?:/i.test(src)) {
          img.title = "外链图片，正在下载到本地缓存";
          img.addEventListener(
            "error",
            () => {
              if (!img.parentNode) return;
              img.parentNode.replaceChild(remotePending(src, props.onRetryImage), img);
            },
            { once: true },
          );
        } else if (src.startsWith("tp-attach://")) {
          markFailed(img, "附件不是图片");
        }
      }),
    );
  }

  async function exportAttachment(href: string) {
    const matched = /^tp-attach:\/\/([A-Za-z0-9-]+)\/(.+)$/.exec(href);
    if (!matched) {
      props.onNotify("附件链接格式不正确");
      return;
    }
    const fileName = decodeURIComponent(matched[2]);
    const cacheName = attachmentCacheName(matched[1], fileName);
    try {
      const target = await save({ title: "保存附件", defaultPath: fileName });
      if (!target) return;
      await api.cacheExport(cacheName, target);
      props.onNotify(`附件已保存：${fileName}`);
    } catch (err) {
      props.onNotify(`附件导出失败：${String(err)}`);
    }
  }

  function decorateLinks(root: HTMLElement) {
    root.querySelectorAll("a").forEach((anchor) => {
      const href = anchor.getAttribute("href") ?? "";
      if (href.startsWith("tp-attach://")) {
        anchor.removeAttribute("href");
        anchor.classList.add("attachment-link");
        if (props.readonly) {
          anchor.style.pointerEvents = "none";
          anchor.classList.add("disabled");
        }
        anchor.addEventListener("click", (event) => {
          event.preventDefault();
          if (props.readonly) return;
          void exportAttachment(href);
        });
      } else if (/^https?:/i.test(href)) {
        anchor.setAttribute("target", "_blank");
        anchor.setAttribute("rel", "noreferrer noopener");
      }
    });
  }

  function assignHeadingIds(root: HTMLElement) {
    const used = new Map<string, number>();
    root.querySelectorAll("h1, h2, h3, h4, h5, h6").forEach((heading) => {
      const base = slugify(heading.textContent ?? "");
      const count = used.get(base) ?? 0;
      used.set(base, count + 1);
      heading.id = count === 0 ? base : `${base}-${count}`;
    });
  }

  async function paint(content: string) {
    if (!bodyEl) return;
    const myToken = (token += 1);
    bodyEl.innerHTML =
      content.trim().length === 0
        ? '<p class="empty-doc">（空文档）</p>'
        : renderMarkdown(content);
    decorateLinks(bodyEl);
    assignHeadingIds(bodyEl);
    await resolveImages(bodyEl, myToken);
  }

  createEffect(() => {
    const content = props.content;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      void paint(content);
    }, 120);
  });

  let detachImages: (() => void) | null = null;

  onMount(() => {
    detachImages = attachImageTools(bodyEl, {
      onResize: (src, width) => {
        if (props.readonly) return;
        props.onResizeImage?.(src, width);
      },
      resolvePath: (name) => api.cachePath(name).catch(() => null),
    });
    bridge.jumpToHeading = (text: string) => {
      const id = slugify(text);
      const target = bodyEl.querySelector(`#${CSS.escape(id)}`);
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    void paint(props.content);
  });

  onCleanup(() => {
    window.clearTimeout(timer);
    detachImages?.();
    detachImages = null;
  });

  return (
    <div class="preview-scroll" ref={scrollEl} classList={{ readonly: props.readonly }}>
      <div
        class="preview-body"
        ref={bodyEl}
        style={{
          "font-family": props.settings.prevFont,
          "font-size": `${Math.round(props.settings.prevSize)}px`,
          "line-height": String(props.settings.prevLine),
        }}
      />
    </div>
  );
}

import { createEffect, onCleanup, onMount } from "solid-js";

/** 1×1 透明像素：占位期间给 img 一个能加载的 src，避免 webview 画破图图标 */
const BLANK_PIXEL =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
import { save } from "@tauri-apps/plugin-dialog";
import { api } from "../lib/ipc";
import { cacheUrl } from "../lib/cache";
import { attachImageTools } from "../lib/imageTools";
import { renderMarkdown } from "../lib/markdown";
import { slugify } from "../lib/outline";
import { attachmentCacheName } from "../lib/textpack";
import { bridge } from "../lib/bridge";
import { remoteError } from "../lib/remoteStatus";
import { isLocalSrc, localImage, onLocalImagesChanged } from "../lib/localImages";
import type { Settings } from "../stores/app";

interface Props {
  tabId: string;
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

  const wrap = document.createElement("div");
  wrap.className = "img-remote-text";

  const text = document.createElement("span");
  const short = url.length > 72 ? `${url.slice(0, 72)}…` : url;
  text.textContent = `外链图片未落到本地：${short}`;
  wrap.appendChild(text);

  const reason = remoteError(url) || remoteError(url.startsWith("//") ? `https:${url}` : url);
  if (reason) {
    const why = document.createElement("span");
    why.className = "img-why";
    const trimmed = reason.length > 160 ? `${reason.slice(0, 160)}…` : reason;
    why.textContent = `原因：${trimmed}`;
    wrap.appendChild(why);
  }

  box.appendChild(wrap);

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

/** 本地文件图片读不出来：路径是明确的，直接把绝对路径摆出来 */
function localMissing(path: string, reason: string): HTMLElement {
  const box = document.createElement("div");
  box.className = "img-failed img-local";

  const wrap = document.createElement("div");
  wrap.className = "img-remote-text";

  const text = document.createElement("span");
  text.textContent = `本地图片读取失败：${path}`;
  wrap.appendChild(text);

  const why = document.createElement("span");
  why.className = "img-why";
  why.textContent = reason;
  wrap.appendChild(why);

  box.appendChild(wrap);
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
        } else if (/^(https?:)?\/\//i.test(src)) {
          // 协议相对地址（//cdn…）在 app 协议下会解析成 tauri://cdn…，补成 https
          if (src.startsWith("//")) img.src = `https:${src}`;
          img.title = "外链图片：未落盘时直接走网络加载，失败可点下方重试";
          img.addEventListener(
            "error",
            () => {
              // 不删掉 <img>：浏览器/WebView 之后仍可能把它加载出来，
              // 只在下面挂一条提示，避免"明明能显示却被占位卡顶掉"
              img.classList.add("img-broken-remote");
              if (img.dataset.tpHint === "1" || !img.parentNode) return;
              img.dataset.tpHint = "1";
              const hint = remotePending(src, props.onRetryImage);
              img.insertAdjacentElement("afterend", hint);
              // 万一只是慢：图片后来加载出来了就把提示撤掉
              img.addEventListener(
                "load",
                () => {
                  hint.remove();
                  img.classList.remove("img-broken-remote");
                },
                { once: true },
              );
            },
            { once: true },
          );
        } else if (src.startsWith("tp-attach://")) {
          markFailed(img, "附件不是图片");
        } else if (isLocalSrc(src)) {
          const info = localImage(props.tabId, src);
          img.dataset.tpSrc = src;
          if (info?.url) {
            img.dataset.localPath = info.path;
            img.title = `本地图片：${info.path}`;
            img.src = info.url;
          } else if (info?.error) {
            img.classList.add("img-broken-remote");
            if (info.perm) {
              // macOS 只授权了 md 文件本身，同目录的 assets/ 没有权限：
              // 说清"怎么办"，而不是把 os error 直接摊给用户
              markFailed(
                img,
                `没有访问权限 · ${info.path}\n授权：在 侧栏 → 打开文件夹 里重新选一次这个目录，或到 系统设置 → 隐私与安全性 → 文件与文件夹 勾选 hangboMD`,
              );
              img.classList.add("img-broken-perm");
            } else {
              markFailed(img, `本地路径：${info.path} · ${info.error}`);
            }
          } else {
            // 还没解析完：别让 webview 按 app 协议去请求相对路径（会画成破图），
            // 先清空 src 留一块淡色占位，解析完成的通知回来后再贴 blob
            img.src = BLANK_PIXEL;
            img.classList.add("img-broken-remote", "img-local-loading");
            img.title = "本地图片读取中…";
          }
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
  let detachLocal: (() => void) | null = null;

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
    // 本地图片解析完成（首次打开时通常晚于渲染）→ 重绘一次，否则一直是"未落盘"占位
    detachLocal = onLocalImagesChanged(() => {
      void paint(props.content);
    });
  });

  onCleanup(() => {
    detachLocal?.();
    detachLocal = null;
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

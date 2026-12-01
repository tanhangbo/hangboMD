import { createEffect, onCleanup, onMount } from "solid-js";
import { cacheUrl } from "../lib/cache";
import { htmlToMarkdown, markdownToHtml } from "../lib/rich";
import { registerRichEditor } from "../lib/richBridge";
import { slugify } from "../lib/outline";
import type { Settings } from "../stores/app";

interface Props {
  content: string;
  settings: Settings;
  onChange: (value: string) => void;
  onNotify: (message: string) => void;
}

const ESCAPABLE = /[&<>"]/g;
const escapeHtml = (text: string) =>
  text.replace(ESCAPABLE, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch] as string);

export default function RichEditor(props: Props) {
  let bodyEl!: HTMLDivElement;
  let emitTimer = 0;
  let lastEmitted = props.content;
  let pendingExternal: string | null = null;
  let composing = false;
  let dirty = false;
  let savedRange: Range | null = null;
  let token = 0;

  // ── 图片：tp-cache 走缓存读取，回调成 blob URL，同时把原始协议留在 data-tp-src ──

  /** 在插入 DOM 之前先把自定义协议摘下来，避免浏览器尝试加载 tp-cache:// */
  function detachProtocols(html: string): string {
    const tmp = document.createElement("div");
    tmp.innerHTML = html;
    tmp.querySelectorAll("img").forEach((img) => {
      const raw = img.getAttribute("src") ?? "";
      if (raw.startsWith("tp-cache://")) {
        img.setAttribute("data-tp-src", raw);
        img.removeAttribute("src");
        img.classList.add("loading");
      }
    });
    return tmp.innerHTML;
  }

  async function resolveImages(myToken: number) {
    const images = Array.from(bodyEl.querySelectorAll<HTMLImageElement>("img[data-tp-src]"));
    await Promise.all(
      images.map(async (img) => {
        const raw = img.getAttribute("data-tp-src") ?? "";
        if (!raw.startsWith("tp-cache://")) return;
        if (img.getAttribute("src")) return;
        const name = raw.slice("tp-cache://".length);
        try {
          const url = await cacheUrl(name);
          if (myToken !== token) return;
          img.src = url;
          img.classList.remove("loading");
        } catch {
          const box = document.createElement("span");
          box.className = "img-failed";
          box.textContent = `图片加载失败 · 缓存缺少 ${name}`;
          img.replaceWith(box);
        }
      }),
    );
  }

  function decorate(root: HTMLElement) {
    root.querySelectorAll("h1, h2, h3, h4, h5, h6").forEach((heading) => {
      heading.id = `rich-${slugify(heading.textContent ?? "")}`;
    });
    root.querySelectorAll("a").forEach((a) => {
      a.setAttribute("title", a.getAttribute("href") ?? "");
    });
  }

  // ── 渲染与序列化 ──────────────────────────────────────────────────

  function paint(markdown: string) {
    const myToken = (token += 1);
    bodyEl.innerHTML =
      markdown.trim().length === 0 ? "<p><br></p>" : detachProtocols(markdownToHtml(markdown));
    decorate(bodyEl);
    void resolveImages(myToken);
  }

  function serialize(): string {
    const clone = bodyEl.cloneNode(true) as HTMLElement;
    // 恢复原始自定义协议，避免把 blob: 写进源码
    clone.querySelectorAll("img[data-tp-src]").forEach((img) => {
      img.setAttribute("src", img.getAttribute("data-tp-src") ?? "");
      img.removeAttribute("data-tp-src");
    });
    clone.querySelectorAll("[data-tp-src]").forEach((el) => el.removeAttribute("class"));
    // 预览时给链接加的 title 不能写回源码
    clone.querySelectorAll("a[title]").forEach((a) => a.removeAttribute("title"));
    const md = htmlToMarkdown(clone.innerHTML);
    return md === "" ? "" : `${md}\n`;
  }

  function flush() {
    window.clearTimeout(emitTimer);
    if (!dirty) return;
    const md = serialize();
    dirty = false;
    if (md !== lastEmitted) {
      lastEmitted = md;
      props.onChange(md);
    }
  }

  function scheduleEmit() {
    window.clearTimeout(emitTimer);
    emitTimer = window.setTimeout(flush, 320);
  }

  // ── 选区保存 / 恢复（工具栏点击会把焦点挪走） ─────────────────────

  function saveRange() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (bodyEl.contains(range.startContainer)) savedRange = range.cloneRange();
  }

  function restoreRange() {
    bodyEl.focus({ preventScroll: true });
    const sel = window.getSelection();
    if (!sel) return;
    if (savedRange && bodyEl.contains(savedRange.startContainer)) {
      sel.removeAllRanges();
      sel.addRange(savedRange);
    } else {
      const range = document.createRange();
      range.selectNodeContents(bodyEl);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    }
  }

  function run(fn: () => void) {
    restoreRange();
    fn();
    dirty = true;
    saveRange();
    scheduleEmit();
  }

  function insertHtml(html: string) {
    run(() => document.execCommand("insertHTML", false, html));
    void resolveImages((token += 1));
  }

  // ── 对外能力 ──────────────────────────────────────────────────────

  const handle = {
    exec: (command: string, value?: string) => run(() => document.execCommand(command, false, value)),
    wrapCode: () =>
      run(() => {
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return;
        const text = sel.toString();
        if (text) {
          document.execCommand("insertHTML", false, `<code>${escapeHtml(text)}</code>`);
          return;
        }
        // 无选区：插入占位词并选中，用户直接输入即可覆盖
        document.execCommand("insertHTML", false, "<code>代码</code>");
        const anchor = sel.anchorNode;
        const code = (anchor instanceof Element ? anchor : anchor?.parentElement)?.closest("code");
        if (code) {
          const range = document.createRange();
          range.selectNodeContents(code);
          sel.removeAllRanges();
          sel.addRange(range);
        }
      }),
    makeLink: () =>
      run(() => {
        const sel = window.getSelection();
        const text = sel?.toString() ?? "";
        const label = text || "链接文字";
        document.execCommand("insertHTML", false, `<a href="https://">${escapeHtml(label)}</a>`);
      }),
    formatBlock: (tag: "blockquote" | "h1" | "h2") =>
      run(() => document.execCommand("formatBlock", false, `<${tag}>`)),
    toggleList: (kind: "ul" | "ol") =>
      run(() => document.execCommand(kind === "ul" ? "insertUnorderedList" : "insertOrderedList", false)),
    indent: (direction: "in" | "out") =>
      run(() => document.execCommand(direction === "in" ? "indent" : "outdent", false)),
    insertMarkdown: (md: string) => {
      const html = detachProtocols(markdownToHtml(md));
      insertHtml(`${html}<p><br></p>`);
    },
    selectedText: () => window.getSelection()?.toString() ?? "",
    selectAll: () =>
      run(() => {
        const range = document.createRange();
        range.selectNodeContents(bodyEl);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      }),
    focus: () => {
      restoreRange();
    },
    jumpToHeading: (text: string) => {
      const id = `rich-${slugify(text)}`;
      const target = bodyEl.querySelector(`#${CSS.escape(id)}`);
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
    },
  };

  // ── 生命周期 ──────────────────────────────────────────────────────

  onMount(() => {
    paint(props.content);
    const unregister = registerRichEditor(handle);
    const onSelection = () => saveRange();
    document.addEventListener("selectionchange", onSelection);
    onCleanup(() => {
      document.removeEventListener("selectionchange", onSelection);
      unregister();
    });
  });

  onCleanup(() => {
    window.clearTimeout(emitTimer);
    // 离开编辑模式前把最后一段改动交出去（此时 DOM 还在）
    flush();
  });

  createEffect(() => {
    const next = props.content;
    if (next === lastEmitted) return;
    if (document.activeElement === bodyEl) {
      // 正打字时不重绘，避免光标乱跳；等失焦再补
      pendingExternal = next;
      return;
    }
    lastEmitted = next;
    paint(next);
  });

  return (
    <div class="preview-scroll rich-scroll">
      <div
        class="preview-body rich-body"
        ref={bodyEl}
        contenteditable="true"
        spellcheck={false}
        style={{
          "font-family": props.settings.prevFont,
          "font-size": `${Math.round(props.settings.prevSize)}px`,
          "line-height": String(props.settings.prevLine),
        }}
        onBlur={() => {
          flush();
          if (pendingExternal !== null && pendingExternal !== lastEmitted) {
            const next = pendingExternal;
            pendingExternal = null;
            lastEmitted = next;
            paint(next);
          }
        }}
        onInput={() => {
          dirty = true;
          if (!composing) scheduleEmit();
        }}
        onCompositionStart={() => {
          composing = true;
        }}
        onCompositionEnd={() => {
          composing = false;
          dirty = true;
          scheduleEmit();
        }}
        onPaste={(event) => {
          const data = event.clipboardData;
          if (!data) return;
          if (Array.from(data.files).some((file) => file.type.startsWith("image/"))) return; // 交给全局粘贴处理
          const text = data.getData("text/plain");
          if (!text) return;
          event.preventDefault();
          run(() => document.execCommand("insertText", false, text));
        }}
        onClick={(event) => {
          const anchor = (event.target as HTMLElement).closest("a");
          if (anchor && !event.ctrlKey && !event.metaKey) event.preventDefault();
        }}
        onKeyDown={(event) => {
          if (event.key === "Tab") {
            event.preventDefault();
            const inList = Boolean(window.getSelection()?.anchorNode?.parentElement?.closest("li"));
            if (inList) document.execCommand(event.shiftKey ? "outdent" : "indent", false);
            else document.execCommand("insertText", false, "  ");
            scheduleEmit();
          }
          if (event.key === "Escape") {
            bodyEl.blur();
          }
        }}
      />
    </div>
  );
}

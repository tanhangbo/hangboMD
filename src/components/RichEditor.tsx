import { createEffect, onCleanup, onMount } from "solid-js";
import {
  Editor,
  defaultValueCtx,
  editorViewCtx,
  editorViewOptionsCtx,
  rootCtx,
} from "@milkdown/kit/core";
import {
  commonmark,
  htmlSchema,
  toggleLinkCommand,
} from "@milkdown/kit/preset/commonmark";
import { escapeImagePaths } from "../lib/markdown";
import { gfm } from "@milkdown/kit/preset/gfm";
import { clipboard } from "@milkdown/kit/plugin/clipboard";
import { cursor } from "@milkdown/kit/plugin/cursor";
import { history } from "@milkdown/kit/plugin/history";
import { indent } from "@milkdown/kit/plugin/indent";
import { listener, listenerCtx } from "@milkdown/kit/plugin/listener";
import { trailing } from "@milkdown/kit/plugin/trailing";
import { $view, callCommand, getMarkdown, insert, replaceAll } from "@milkdown/kit/utils";
import { chainCommands, lift, selectAll, setBlockType, toggleMark, wrapIn } from "@milkdown/kit/prose/commands";
import { liftListItem, sinkListItem, wrapInList } from "@milkdown/kit/prose/schema-list";
import { redo, undo } from "@milkdown/kit/prose/history";
import { TextSelection } from "@milkdown/kit/prose/state";
import { cacheUrl } from "../lib/cache";
import { attachImageTools } from "../lib/imageTools";
import { isLocalSrc, localImage, onLocalImagesChanged } from "../lib/localImages";

const BLANK_PIXEL =
  "'+BLANK+'";
import { api } from "../lib/ipc";
import { normalizeMarkdown } from "../lib/markdownFormat";
import { registerRichEditor } from "../lib/richBridge";
import { EMPTY_FORMAT, type FormatState } from "../lib/formatState";
import type { Settings } from "../stores/app";
import "@milkdown/kit/prose/view/style/prosemirror.css";

interface Props {
  tabId: string;
  content: string;
  settings: Settings;
  onChange: (value: string) => void;
  onNotify: (message: string) => void;
  onRetryImage?: (url: string) => void;
}

/** 自定义协议图片在编辑器里换成 blob，原始地址仍留在节点属性里，不被写坏 */
async function hydrateImages(root: HTMLElement, tabId: string) {
  const images = Array.from(root.querySelectorAll<HTMLImageElement>('img[src^="tp-cache://"]'));
  await Promise.all(
    images.map(async (img) => {
      if (img.dataset.tpHydrated === "1" || img.dataset.tpHydrated === "2") return;
      img.dataset.tpHydrated = "1";
      const raw = img.getAttribute("src") ?? "";
      const name = raw.slice("tp-cache://".length);
      try {
        const url = await cacheUrl(name);
        img.dataset.tpSrc = raw;
        img.dataset.tpHydrated = "2";
        if (img.isConnected) img.src = url;
      } catch {
        const box = document.createElement("span");
        box.className = "img-failed";
        box.textContent = `图片加载失败 · 缓存缺少 ${name}`;
        img.replaceWith(box);
      }
    }),
  );

  // 本地文件图片：把 `images/a.png` / `C:\Pics\a.png` 换成解析出来的 blob
  const locals = Array.from(root.querySelectorAll<HTMLImageElement>("img")).filter((img) => {
    const raw = img.dataset.tpSrc ?? img.getAttribute("src") ?? "";
    // 必须挡掉已处理过的：这里改 src 会触发外层 MutationObserver(src)，
    // 不设标记会自己触发自己，直接把主线程打死。
    return isLocalSrc(raw) && img.dataset.tpLocal !== "1";
  });
  for (const img of locals) {
    const raw = img.dataset.tpSrc ?? img.getAttribute("src") ?? "";
    const info = localImage(tabId, raw);
    if (info?.url) {
      img.dataset.tpSrc = raw;
      img.dataset.tpLocal = "1";
      img.dataset.localPath = info.path;
      img.title = `本地图片：${info.path}`;
      if (img.getAttribute("src") !== info.url) img.src = info.url;
    } else if (info?.error) {
      img.dataset.tpLocal = "1";
      img.dataset.tpSrc = raw;
      img.dataset.localPath = info.path;
      img.classList.add("img-broken-local");
      img.title = info.perm
        ? `没有访问权限：${info.path} · 用侧栏「打开文件夹」重新选一次该目录，或到 系统设置 → 隐私与安全性 → 文件与文件夹 勾选 hangboMD`
        : `本地图片读取失败：${info.path} · ${info.error}`;
    } else if (img.dataset.tpBlank !== "1") {
      // 还没解析完：先给透明像素占位。**必须打标记**——外层 MutationObserver 监听
      // attributeFilter:["src"]，同一张图反复赋 src 会自己触发自己，把主线程打死
      // （表现：界面点不动、光标停在手形、只有滚轮还能滚）。
      img.dataset.tpSrc = raw;
      img.dataset.tpBlank = "1";
      img.src = BLANK_PIXEL;
      img.classList.add("img-local-loading");
      img.title = "本地图片读取中…";
    }
    // 解析完成由 onLocalImagesChanged 触发的下一次 hydrate 收尾
  }
}

export default function RichEditor(props: Props) {
  let hostEl!: HTMLDivElement;
  let editor: Editor | null = null;
  let lastEmitted = props.content;
  let emitTimer = 0;
  let observer: MutationObserver | null = null;
  let detachImageTools: (() => void) | null = null;

  /** 编辑区的排版：字体/字号/行高改动要立即生效，不能只在建编辑器那一刻设一次 */
  let richView: HTMLElement | null = null;
  const applyTypography = () => {
    if (!richView) return;
    richView.style.fontFamily = props.settings.prevFont;
    richView.style.fontSize = `${Math.round(props.settings.prevSize)}px`;
    richView.style.lineHeight = String(props.settings.prevLine);
  };

  const emit = (raw: string) => {
    const markdown = normalizeMarkdown(raw);
    if (markdown === lastEmitted) return;
    lastEmitted = markdown;
    props.onChange(markdown);
  };

  const scheduleEmit = () => {
    window.clearTimeout(emitTimer);
    emitTimer = window.setTimeout(() => {
      if (!editor) return;
      emit(editor.action(getMarkdown()));
    }, 260);
  };

  const flush = () => {
    window.clearTimeout(emitTimer);
    if (!editor) return;
    emit(editor.action(getMarkdown()));
  };

  /** 在 ProseMirror 状态上跑命令，保持焦点 */
  const run = (fn: (state: any, dispatch: any, view: any) => boolean | void) => {
    if (!editor) return;
    editor.action((ctx) => {
      const view = ctx.get(editorViewCtx);
      const dispatch = (tr: unknown) => view.dispatch(tr as never);
      fn(view.state, dispatch, view);
      view.focus();
    });
    scheduleEmit();
  };

  const handle = {
    exec: (command: string) => {
      if (!editor) return;
      if (command === "undo") return run((s, d) => void undo(s, d));
      if (command === "redo") return run((s, d) => void redo(s, d));
      if (command === "bold") return run((s, d) => void toggleMark(s.schema.marks.strong)(s, d));
      if (command === "italic")
        return run((s, d) => void toggleMark(s.schema.marks.emphasis)(s, d));
      if (command === "copy" || command === "cut" || command === "paste") {
        editor.action((ctx) => ctx.get(editorViewCtx).focus());
        try {
          document.execCommand(command);
        } catch {
          props.onNotify("该操作请在编辑区用 Ctrl+C / X / V");
        }
      }
    },
    wrapCode: () => run((s, d) => void toggleMark(s.schema.marks.inlineCode)(s, d)),
    toggleStrike: () => run((s, d) => void toggleMark(s.schema.marks.strikethrough)(s, d)),
    makeLink: () => {
      if (!editor) return;
      editor.action(callCommand(toggleLinkCommand.key, { href: "https://" }));
      scheduleEmit();
    },
    formatBlock: (tag: "blockquote" | "p" | "h1" | "h2" | "h3" | "h4" | "h5" | "h6") => {
      run((s, d) => {
        if (tag === "blockquote") {
          // 父节点是段落的容器，要往上找，别只看 $from.parent —— 否则每次点都再套一层引用
          let inQuote = false;
          for (let depth = s.selection.$from.depth; depth > 0; depth -= 1) {
            if (s.selection.$from.node(depth).type.name === "blockquote") inQuote = true;
          }
          if (inQuote) lift(s, d);
          else wrapIn(s.schema.nodes.blockquote)(s, d);
          return;
        }
        if (tag === "p") {
          setBlockType(s.schema.nodes.paragraph)(s, d);
          return;
        }
        const level = Number(tag.slice(1)) || 1;
        setBlockType(s.schema.nodes.heading, { level })(s, d);
      });
    },
    toggleList: (kind: "ul" | "ol") => {
      run((s, d) => {
        const itemType = s.schema.nodes.list_item;
        const listType = kind === "ul" ? s.schema.nodes.bullet_list : s.schema.nodes.ordered_list;
        const $from = s.selection.$from;
        let same = false;
        let anyList = false;
        for (let depth = $from.depth; depth > 0; depth -= 1) {
          const node = $from.node(depth);
          if (node.type === listType) same = true;
          if (node.type === s.schema.nodes.bullet_list || node.type === s.schema.nodes.ordered_list) {
            anyList = true;
          }
        }
        if (same) {
          liftListItem(itemType)(s, d);
        } else if (anyList) {
          chainCommands(liftListItem(itemType), wrapInList(listType))(s, d);
        } else {
          wrapInList(listType)(s, d);
        }
      });
    },
    indent: (direction: "in" | "out") => {
      run((s, d) => {
        if (s.selection.$from.parent.type.name !== "list_item") return;
        if (direction === "in") sinkListItem(s.schema.nodes.list_item)(s, d);
        else liftListItem(s.schema.nodes.list_item)(s, d);
      });
    },
    insertMarkdown: (md: string) => {
      if (!editor) return;
      editor.action(insert(md));
      scheduleEmit();
      window.setTimeout(() => void hydrateImages(hostEl, props.tabId), 150);
    },
    toggleTask: () => {
      run((s, d, view) => {
        const itemType = s.schema.nodes.list_item;
        const bullet = s.schema.nodes.bullet_list;
        const $from = s.selection.$from;
        let found: { pos: number; node: any } | null = null;
        for (let depth = $from.depth; depth > 0; depth -= 1) {
          const node = $from.node(depth);
          if (node.type === itemType) {
            found = { pos: $from.before(depth), node };
            break;
          }
        }
        if (found) {
          // 已经在列表里：无勾选框 → 未勾选 → 已勾选 → 无勾选框
          const checked = found.node.attrs.checked;
          const next = checked === null || checked === undefined ? false : checked ? null : true;
          view.dispatch(s.tr.setNodeMarkup(found.pos, undefined, { ...found.node.attrs, checked: next }));
          return;
        }
        wrapInList(bullet)(s, d);
        // 刚包出来的列表项补上勾选框
        const after = view.state;
        const ranges: { pos: number; node: any }[] = [];
        after.doc.nodesBetween(after.selection.from, after.selection.to, (node: any, pos: number) => {
          if (node.type === itemType) ranges.push({ pos, node });
          return true;
        });
        if (ranges.length === 0) return;
        let tr = after.tr;
        for (const range of ranges) {
          tr = tr.setNodeMarkup(range.pos, undefined, { ...range.node.attrs, checked: false });
        }
        view.dispatch(tr);
      });
    },
    codeBlock: () => {
      // 直接把当前块变成代码块：比插入 ``` 围栏稳，光标在列表 / 引用里也不会套错层级
      run((s, d) => setBlockType(s.schema.nodes.code_block)(s, d));
    },
    formatState: (): FormatState => {
      if (!editor) return EMPTY_FORMAT;
      const read = editor.action((ctx) => {
        const view = ctx.get(editorViewCtx);
        const s = view.state;
        const { from, to } = s.selection;
        // Ctrl+A 选全文档时 ProseMirror 给的是 AllSelection（from=0、$from 落在 doc 上），
        // 统一解析成「选区起点所在的最内层文本块」，块级样式才不会读成正文
        const $from = s.doc.resolve(Math.min(Math.max(from, 1), s.doc.content.size));
        const parent = $from.parent;
        const state: FormatState = {
          heading: parent.type.name === "heading" ? Number(parent.attrs.level) || 0 : 0,
          quote: false,
          ul: false,
          ol: false,
          task: false,
          bold: false,
          italic: false,
          strike: false,
          code: false,
          link: false,
          codeBlock: parent.type.name === "code_block",
        };
        for (let depth = $from.depth; depth > 0; depth -= 1) {
          const node = $from.node(depth);
          if (node.type.name === "blockquote") state.quote = true;
          if (node.type.name === "bullet_list") state.ul = true;
          if (node.type.name === "ordered_list") state.ol = true;
          if (node.type.name === "list_item" && node.attrs.checked !== null && node.attrs.checked !== undefined) {
            state.task = true;
          }
        }
        const marks = s.storedMarks ?? $from.marks();
        // 有选区时看整段是否都带这个标记（光标附近的 marks() 在边界上不可靠），
        // 空选区才看光标 / storedMarks
        const has = (name: string) => {
          const type = s.schema.marks[name];
          if (!type) return false;
          if (from !== to) return s.doc.rangeHasMark(from, to, type);
          return marks.some((mark: any) => mark.type.name === name);
        };
        state.bold = has("strong");
        state.italic = has("emphasis");
        state.strike = has("strikethrough");
        state.code = has("inlineCode");
        state.link = has("link");
        return state;
      });
      return read || EMPTY_FORMAT;
    },
    insertImage: (src: string) => {
      if (!editor) return;
      const current = editor;
      current.action((ctx) => {
        const view = ctx.get(editorViewCtx);
        const node = view.state.schema.nodes.image.create({ src, alt: "" });
        view.dispatch(view.state.tr.replaceSelectionWith(node));
        view.focus();
      });
      scheduleEmit();
      window.setTimeout(() => void hydrateImages(hostEl, props.tabId), 150);
    },
    selectedText: (): string => {
      if (!editor) return "";
      return editor.action((ctx) => {
        const view = ctx.get(editorViewCtx);
        const { from, to } = view.state.selection;
        return view.state.doc.textBetween(from, to, "\n");
      });
    },
    selectAll: () => run((s, d) => void selectAll(s, d)),
    focus: () => {
      editor?.action((ctx) => ctx.get(editorViewCtx).focus());
    },
    resizeImage: (src: string, width: number) => {
      if (!editor) return;
      const w = Math.round(width);
      editor.action((ctx) => {
        const view = ctx.get(editorViewCtx);
        const schema = view.state.schema;
        const hit: { pos: number; node: any }[] = [];
        view.state.doc.descendants((node, pos) => {
          if (hit.length > 0) return false;
          if (node.type.name === "image" && node.attrs.src === src) {
            hit.push({ pos, node });
            return false;
          }
          if (node.type.name === "html" && String(node.attrs.value ?? "").includes(src)) {
            hit.push({ pos, node });
            return false;
          }
          return true;
        });
        const found = hit[0];
        if (!found) return;
        const tr = view.state.tr;
        if (found.node.type.name === "image") {
          const alt = String(found.node.attrs.alt ?? "").replace(/"/g, "&quot;");
          const value = `<img src="${src}"${alt ? ` alt="${alt}"` : ""} width="${w}">`;
          tr.replaceWith(found.pos, found.pos + found.node.nodeSize, schema.nodes.html.create({ value }));
        } else {
          let value = String(found.node.attrs.value ?? "");
          if (/\bwidth\s*=\s*"[^"]*"/.test(value)) {
            value = value.replace(/\bwidth\s*=\s*"[^"]*"/, `width="${w}"`);
          } else if (/\bwidth\s*=\s*'[^']*'/.test(value)) {
            value = value.replace(/\bwidth\s*=\s*'[^']*'/, `width="${w}"`);
          } else {
            value = value.replace(/\s*\/?>$/, ` width="${w}">`);
          }
          tr.setNodeMarkup(found.pos, undefined, { value });
        }
        view.dispatch(tr);
      });
      window.setTimeout(() => void hydrateImages(hostEl, props.tabId), 80);
      scheduleEmit();
    },
    jumpToHeading: (text: string) => {
      if (!editor) return;
      editor.action((ctx) => {
        const view = ctx.get(editorViewCtx);
        let target: number | null = null;
        view.state.doc.descendants((node, pos) => {
          if (target !== null) return false;
          if (node.type.name === "heading" && node.textContent.trim() === text.trim()) {
            target = pos;
            return false;
          }
          return true;
        });
        if (target === null) return;
        const headingPos = target + 1;
        const selection = TextSelection.near(view.state.doc.resolve(headingPos));
        view.dispatch(view.state.tr.setSelection(selection));
        view.focus();
        // ProseMirror 的 scrollIntoView 在嵌套滚动容器里不保证生效，这里自己算位置
        window.requestAnimationFrame(() => {
          const anchor = view.domAtPos(headingPos).node;
          const el = (anchor.nodeType === 1 ? anchor : anchor.parentElement) as HTMLElement | null;
          if (!el) return;
          const offset = el.getBoundingClientRect().top - hostEl.getBoundingClientRect().top;
          hostEl.scrollTop = Math.max(0, hostEl.scrollTop + offset - 8);
        });
      });
    },
  };

  /** html 节点（如 <img width="560">）按真实 HTML 渲染，回写时原样保留 */
  const htmlNodeView = $view(htmlSchema.node, () => (initial: any) => {
    const dom = document.createElement("span");
    dom.className = "md-html";
    let node = initial;
    const render = (value: string) => {
      dom.innerHTML = value;
      void hydrateImages(dom, props.tabId);
    };
    render(node.attrs.value);
    return {
      dom,
      update: (next: any) => {
        if (next.type !== initial.type) return false;
        if (next.attrs.value !== node.attrs.value) {
          node = next;
          render(next.attrs.value);
        }
        return true;
      },
    };
  });

  onMount(() => {
    // 外链图片在 webview 里可能因防盗链/网络失败而空白：给个可点的占位，点了重新下载
    const onImgError = (event: Event) => {
      const el = event.target as HTMLElement | null;
      if (!el || el.tagName !== "IMG") return;
      const img = el as HTMLImageElement;
      const src = img.getAttribute("src") ?? "";
      if (!/^https?:/i.test(src)) return;
      img.classList.add("img-broken-remote");
      img.dataset.tpRetry = src;
      img.title = "外链图片未下载到本地，点击重试";
    };
    const onImgClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const img = target?.closest?.("img[data-tp-retry]") as HTMLImageElement | null;
      if (!img) return;
      const url = img.dataset.tpRetry;
      if (!url) return;
      event.preventDefault();
      event.stopPropagation();
      props.onRetryImage?.(url);
    };
    hostEl.addEventListener("error", onImgError, true);
    hostEl.addEventListener("click", onImgClick, true);
    onCleanup(() => {
      hostEl.removeEventListener("error", onImgError, true);
      hostEl.removeEventListener("click", onImgClick, true);
    });

    void (async () => {
      const created = await Editor.make()
        .config((ctx) => {
          ctx.set(rootCtx, hostEl);
          ctx.set(defaultValueCtx, props.content);
          ctx.update(editorViewOptionsCtx, (prev) => ({
            ...prev,
            attributes: {
              class: "preview-body milkdown-body",
              spellcheck: "false",
              autocorrect: "off",
              autocapitalize: "off",
            },
          }));
          ctx.get(listenerCtx).markdownUpdated(() => scheduleEmit());
        })
        .use(commonmark)
        .use(gfm)
        .use(listener)
        .use(history)
        .use(clipboard)
        .use(cursor)
        .use(trailing)
        .use(indent)
        .use(htmlNodeView)
        .create();

      editor = created;

      // 编辑器是异步创建的：初始化这几百毫秒里 props.content 可能已经变了
      // （典型场景：打开文档时外链图片刚下载完、tp-cache 改写刚回来），
      // 这里补一次同步，否则编辑模式会一直停在外链地址上显示不出来。
      const initial = escapeImagePaths(props.content);
      if (initial !== lastEmitted) {
        lastEmitted = initial;
        created.action(replaceAll(initial, true));
        void hydrateImages(hostEl, props.tabId);
      }
      const unregister = registerRichEditor(handle);
      created.action((ctx) => {
        const view = ctx.get(editorViewCtx);
        richView = view.dom;
        applyTypography();
      });
      void hydrateImages(hostEl, props.tabId);

      detachImageTools = attachImageTools(hostEl, {
        onResize: (src, width) => handle.resizeImage(src, width),
        resolvePath: (name) => api.cachePath(name).catch(() => null),
      });

      let hydrateTimer = 0;
      observer = new MutationObserver(() => {
        window.clearTimeout(hydrateTimer);
        hydrateTimer = window.setTimeout(() => void hydrateImages(hostEl, props.tabId), 60);
      });
      observer.observe(hostEl, { childList: true, subtree: true, attributeFilter: ["src"] });

      onCleanup(() => {
        window.clearTimeout(hydrateTimer);
        detachImageTools?.();
        detachImageTools = null;
        observer?.disconnect();
        unregister();
        flush();
        void created.destroy();
        editor = null;
      });
    })();
  });

  createEffect(() => {
    // 读一下这三个字段，设置面板里改字体/字号/行高就能立刻看到效果
    void props.settings.prevFont;
    void props.settings.prevSize;
    void props.settings.prevLine;
    applyTypography();
  });

  createEffect(() => {
    // Milkdown/ProseMirror 的解析器同样会在空格处截断图片地址，
    // `![](assets/驱动 - ZMQ.png)` 会被当成纯文本。喂进去之前先统一转成 %20，
    // 用户随后一编辑，编辑器回吐的 markdown 里自然就是 %20 形式。
    const next = escapeImagePaths(props.content);
    if (!editor || next === lastEmitted) return;
    lastEmitted = next;
    editor.action(replaceAll(next, true));
  });

  // 本地图片解析完成（首次打开时通常晚于编辑器就绪）→ 补一次贴图
  let detachLocal: (() => void) | null = null;
  onMount(() => {
    detachLocal = onLocalImagesChanged(() => {
      // 占位图要先把标记摘掉，否则下一次 hydrate 会跳过它们，一直停在透明像素
      hostEl.querySelectorAll<HTMLImageElement>("img[data-tp-blank]").forEach((img) => {
        delete img.dataset.tpBlank;
      });
      if (editor) void hydrateImages(hostEl, props.tabId);
    });
  });
  onCleanup(() => {
    detachLocal?.();
    detachLocal = null;
    window.clearTimeout(emitTimer);
  });

  return <div class="preview-scroll rich-scroll" ref={hostEl} />;
}

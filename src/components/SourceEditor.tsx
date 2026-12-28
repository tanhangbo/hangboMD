import { Show, createEffect, createSignal, onCleanup, untrack } from "solid-js";
import { Compartment, EditorState, Extension } from "@codemirror/state";
import {
  EditorView,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  hoverTooltip,
  keymap,
  lineNumbers,
  placeholder,
} from "@codemirror/view";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentLess,
  indentMore,
  indentWithTab,
  redo as historyRedo,
  undo as historyUndo,
} from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";
import { SearchCursor } from "@codemirror/search";
import { searchHighlight, setSearchMatches, type MatchRange } from "../editor/search";
import { bridge } from "../lib/bridge";
import { EMPTY_FORMAT, type FormatState } from "../lib/formatState";

interface Props {
  tabId: string;
  content: string;
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  /** 深色主题下换一套可读的高亮色 */
  dark?: boolean;
  onChange: (value: string) => void;
}

const markdownHighlight = HighlightStyle.define([
  { tag: t.heading1, color: "#17458f", fontWeight: "700", fontSize: "1.18em" },
  { tag: t.heading2, color: "#17458f", fontWeight: "700", fontSize: "1.08em" },
  { tag: t.heading3, color: "#24548f", fontWeight: "640" },
  { tag: [t.heading4, t.heading5, t.heading6], color: "#3d5a80", fontWeight: "600" },
  { tag: t.strong, color: "#1b1f27", fontWeight: "700" },
  { tag: t.emphasis, fontStyle: "italic" },
  { tag: t.strikethrough, textDecoration: "line-through", color: "#8a93a3" },
  { tag: t.link, color: "#2f6bd8", textDecoration: "underline" },
  { tag: t.url, color: "#7b8496" },
  { tag: t.monospace, color: "#9a4d16" },
  { tag: t.meta, color: "#a7afbe" },
  { tag: t.comment, color: "#8a93a3", fontStyle: "italic" },
]);

const markdownHighlightDark = HighlightStyle.define([
  { tag: t.heading1, color: "#8fb8ff", fontWeight: "700", fontSize: "1.18em" },
  { tag: t.heading2, color: "#8fb8ff", fontWeight: "700", fontSize: "1.08em" },
  { tag: t.heading3, color: "#a6c4ff", fontWeight: "640" },
  { tag: [t.heading4, t.heading5, t.heading6], color: "#b9cbec", fontWeight: "600" },
  { tag: t.strong, color: "#f2f2f5", fontWeight: "700" },
  { tag: t.emphasis, fontStyle: "italic" },
  { tag: t.strikethrough, textDecoration: "line-through", color: "#9a9aa3" },
  { tag: t.link, color: "#7fb0ff", textDecoration: "underline" },
  { tag: t.url, color: "#a2a8b8" },
  { tag: t.monospace, color: "#e6b077" },
  { tag: t.meta, color: "#aab2c0" },
  { tag: t.comment, color: "#9a9aa3", fontStyle: "italic" },
]);

function fontTheme(family: string, size: number, line: number, dark = false): Extension {
  return EditorView.theme({
    "&": { height: "100%", backgroundColor: "transparent" },
    ".cm-scroller": {
      fontFamily: family,
      fontSize: `${Math.round(size)}px`,
      lineHeight: String(line),
    },

    ".cm-gutters": {
      backgroundColor: "transparent",
      border: "none",
      color: dark ? "#5f6270" : "#b3b9c6",
    },
    ".cm-activeLine": { backgroundColor: dark ? "rgba(140, 170, 255, 0.07)" : "rgba(90, 130, 220, 0.045)" },
    ".cm-activeLineGutter": { backgroundColor: "transparent" },
    ".cm-selectionBackground, ::selection": {
      backgroundColor: dark ? "rgba(90, 140, 255, 0.34) !important" : "#dbe6ff !important",
    },
    ".cm-content": { color: dark ? "#dcdce3" : "#1c2127", padding: "16px 0 40vh 0" },
  });
}

/** 悬停在 tp-cache / tp-attach 链接上的提示 */
const protocolTooltip = hoverTooltip((view, pos) => {
  const line = view.state.doc.lineAt(pos);
  const re = /tp-(cache|attach):\/\/[^\s)\]]+/g;
  let match: RegExpExecArray | null = null;
  let found: RegExpExecArray | null = null;
  while ((match = re.exec(line.text))) {
    const start = line.from + match.index;
    const end = start + match[0].length;
    if (pos >= start && pos <= end) found = match;
  }
  if (!found) return null;
  const kind = found[1];
  const start = line.from + found.index;
  return {
    pos: start,
    end: start + found[0].length,
    above: true,
    create() {
      const dom = document.createElement("div");
      dom.className = "tp-tooltip";
      dom.textContent =
        kind === "cache"
          ? "该图片存放在 hangboMD 全局缓存，外部打开此 md 无法显示"
          : "该附件存放在 hangboMD 全局缓存，外部打开此 md 无法下载";
      return { dom };
    },
  };
});

export default function SourceEditor(props: Props) {
  let host!: HTMLDivElement;
  let view: EditorView | null = null;
  let inputRef: HTMLInputElement | undefined;

  const [showSearch, setShowSearch] = createSignal(false);
  const [query, setQuery] = createSignal("");
  const [count, setCount] = createSignal(0);
  const [hitIndex, setHitIndex] = createSignal(0);

  let matches: MatchRange[] = [];
  let searchTimer: number | undefined;
  const themeCompartment = new Compartment();

  function recompute(): number {
    matches = [];
    const doc = view?.state.doc;
    const q = query();
    if (doc && q.length > 0) {
      try {
        for (const range of new SearchCursor(doc, q, 0, doc.length, (s) => s.toLowerCase())) {
          matches.push({ from: range.from, to: range.to });
          if (matches.length > 5000) break;
        }
      } catch {
        matches = [];
      }
    }
    setCount(matches.length);
    setHitIndex(0);
    view?.dispatch({ effects: setSearchMatches.of(matches) });
    return matches.length;
  }

  function step(direction: 1 | -1) {
    if (!view || matches.length === 0) return;
    const selection = view.state.selection.main;
    let index = -1;

    if (direction > 0) {
      index = matches.findIndex((m) => m.from > selection.to);
      if (index < 0) index = 0;
    } else {
      for (let i = matches.length - 1; i >= 0; i -= 1) {
        if (matches[i].to < selection.from) {
          index = i;
          break;
        }
      }
      if (index < 0) index = matches.length - 1;
    }

    const target = matches[index];
    view.dispatch({
      selection: { anchor: target.from, head: target.to },
      scrollIntoView: true,
    });
    setHitIndex(index + 1);
  }

  function openSearch() {
    setShowSearch(true);
    queueMicrotask(() => {
      inputRef?.focus();
      inputRef?.select();
    });
    if (query()) recompute();
  }

  function closeSearch() {
    setShowSearch(false);
    matches = [];
    setCount(0);
    setHitIndex(0);
    view?.dispatch({ effects: setSearchMatches.of([]) });
    view?.focus();
  }

  function wrapSelection(before: string, after = before) {
    if (!view) return;
    const selection = view.state.selection.main;
    const inner = view.state.sliceDoc(selection.from, selection.to);
    view.dispatch({
      changes: { from: selection.from, to: selection.to, insert: before + inner + after },
      selection:
        selection.from === selection.to
          ? { anchor: selection.from + before.length }
          : { anchor: selection.from + before.length, head: selection.to + before.length },
      scrollIntoView: true,
    });
    view.focus();
  }

  function applyLinePrefix(prefix: string) {
    if (!view) return;
    const doc = view.state.doc;
    const selection = view.state.selection.main;
    const first = doc.lineAt(selection.from).number;
    const last = doc.lineAt(selection.to).number;
    // 前缀 → 用来判断「这一行已经是这种块了」的正则；标题不分级别，统一切换
    const kinds: Record<string, RegExp> = {
      "# ": /^#{1,6}\s+/,
      "## ": /^#{1,6}\s+/,
      "### ": /^#{1,6}\s+/,
      "#### ": /^#{1,6}\s+/,
      "##### ": /^#{1,6}\s+/,
      "###### ": /^#{1,6}\s+/,
      "> ": /^>\s+/,
      "- ": /^[-*+]\s+/,
      "1. ": /^\d+[.)]\s+/,
    };
    const isHeading = prefix.startsWith("#");
    const test = kinds[prefix] ?? new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);
    const lines = [];
    for (let number = first; number <= last; number += 1) lines.push(doc.line(number));
    const allPrefixed = lines.every((line) => test.test(line.text));
    const changes = lines.map((line) => {
      const stripped = isHeading
        ? line.text.replace(/^#{1,6}\s+/, "")
        : prefix === "> "
          ? line.text.replace(/^>\s+/, "")
          : prefix === "- "
            ? line.text.replace(/^[-*+]\s+/, "")
            : prefix === "1. "
              ? line.text.replace(/^\d+[.)]\s+/, "")
              : line.text.replace(test, "");
      return {
        from: line.from,
        to: line.to,
        insert: allPrefixed ? stripped : prefix + stripped,
      };
    });
    view.dispatch({
      changes,
      selection: { anchor: view.state.selection.main.anchor, head: view.state.selection.main.head },
    });
    view.focus();
  }

  /** 去掉选中行开头的标题 / 引用 / 列表标记，回到正文 */
  function clearBlock() {
    if (!view) return;
    const doc = view.state.doc;
    const selection = view.state.selection.main;
    const first = doc.lineAt(selection.from).number;
    const last = doc.lineAt(selection.to).number;
    const strip = /^(\s*)(?:#{1,6}\s+|>\s*|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/;
    const changes = [];
    for (let number = first; number <= last; number += 1) {
      const line = doc.line(number);
      const cut = line.text.match(strip)?.[0].length ?? 0;
      if (cut > 0) changes.push({ from: line.from, to: line.from + cut, insert: "" });
    }
    if (changes.length > 0) view.dispatch({ changes });
    view.focus();
  }

  /** 选中行切换任务清单 */
  function taskList() {
    if (!view) return;
    const doc = view.state.doc;
    const selection = view.state.selection.main;
    const first = doc.lineAt(selection.from).number;
    const last = doc.lineAt(selection.to).number;
    const taskRe = /^(\s*)[-*+]\s+\[[ xX]\]\s+/;
    const blockRe = /^(\s*)(?:#{1,6}\s+|>\s*|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/;
    const lines = [];
    for (let number = first; number <= last; number += 1) lines.push(doc.line(number));
    const allTask = lines.every((line) => taskRe.test(line.text));
    const changes = lines.map((line) => {
      if (allTask) {
        const cut = line.text.match(taskRe)?.[0].length ?? 0;
        return { from: line.from, to: line.from + cut, insert: "" };
      }
      const indent = line.text.match(blockRe)?.[1] ?? "";
      const body = line.text.replace(blockRe, "$1");
      return { from: line.from, to: line.to, insert: `${indent}- [ ] ${body.slice(indent.length)}` };
    });
    view.dispatch({ changes });
    view.focus();
  }

  /** 选区包成代码块；没选区就把当前行整行变成代码块，光标落在围栏里 */
  function codeBlock() {
    if (!view) return;
    const doc = view.state.doc;
    const selection = view.state.selection.main;
    if (selection.from !== selection.to) {
      const inner = doc.sliceString(selection.from, selection.to);
      const text = `\`\`\`\n${inner}\n\`\`\``;
      const anchor = selection.from + text.indexOf("\n") + 1;
      view.dispatch({
        changes: { from: selection.from, to: selection.to, insert: text },
        selection: { anchor, head: anchor },
        scrollIntoView: true,
      });
      view.focus();
      return;
    }
    const line = doc.lineAt(selection.from);
    const body = line.text.trim();
    const text = body ? `\`\`\`\n${line.text}\n\`\`\`` : "```\n\n```";
    const anchor = line.from + (body ? 4 + line.text.length : 4);
    view.dispatch({
      changes: { from: line.from, to: line.to, insert: text },
      selection: { anchor, head: anchor },
      scrollIntoView: true,
    });
    view.focus();
  }

  /** 包 / 取消包一对行内标记：已经包着就拆掉，否则包上 */
  function toggleWrap(mark: string) {
    if (!view) return;
    const doc = view.state.doc;
    const selection = view.state.selection.main;
    const from = selection.from;
    const to = selection.to;
    const inner = doc.sliceString(from, to);
    const before = doc.sliceString(Math.max(0, from - mark.length), from);
    const after = doc.sliceString(to, Math.min(doc.length, to + mark.length));
    if (before === mark && after === mark && from - mark.length >= 0) {
      view.dispatch({
        changes: [
          { from: from - mark.length, to: from, insert: "" },
          { from: to, to: to + mark.length, insert: "" },
        ],
        selection: { anchor: from - mark.length, head: to - mark.length },
      });
    } else {
      view.dispatch({
        changes: { from, to, insert: mark + inner + mark },
        selection: { anchor: from + mark.length, head: to + mark.length },
        scrollIntoView: true,
      });
    }
    view.focus();
  }

  /** 光标所在行的块级样式 + 选区两侧的行内标记，给工具栏做高亮 */
  function readFormatState(): FormatState {
    if (!view) return EMPTY_FORMAT;
    const doc = view.state.doc;
    const selection = view.state.selection.main;
    const text = doc.lineAt(selection.from).text;
    const task = /^\s*[-*+]\s+\[[ xX]\]\s/.test(text);
    const before = doc.sliceString(Math.max(0, selection.from - 4), selection.from);
    const after = doc.sliceString(selection.to, Math.min(doc.length, selection.to + 4));
    const wrapped = (mark: string) => before.endsWith(mark) && after.startsWith(mark);
    const bold = wrapped("**");
    return {
      heading: text.match(/^\s*(#{1,6})\s+/)?.[1].length ?? 0,
      quote: /^\s*>\s?/.test(text),
      ul: !task && /^\s*[-*+]\s/.test(text),
      ol: /^\s*\d+[.)]\s/.test(text),
      task,
      bold,
      italic: !bold && wrapped("*"),
      strike: wrapped("~~"),
      code: wrapped("`") && !wrapped("``"),
      link: /\]$/.test(before) && /^\(/.test(after),
      codeBlock: /^\s*(```|~~~)/.test(text),
    };
  }

  function insertBlock(text: string) {
    if (!view) return;
    const doc = view.state.doc;
    const selection = view.state.selection.main;
    const line = doc.lineAt(selection.from);
    let lead = "";
    if (selection.from !== line.from && line.text.trim() !== "") lead = "\n\n";
    else if (line.text.trim() !== "") lead = "\n";
    const body = lead + text.replace(/\n+$/, "") + "\n";
    view.dispatch({
      changes: { from: selection.from, to: selection.to, insert: body },
      selection: { anchor: selection.from + body.length },
      scrollIntoView: true,
    });
    view.focus();
  }

  function buildEditor() {
    const initial = untrack(() => props.content);
    view?.destroy();
    view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: initial,
        extensions: [
          lineNumbers(),
          highlightActiveLine(),
          highlightActiveLineGutter(),
          drawSelection(),
          dropCursor(),
          history(),
          EditorView.lineWrapping,
          markdown({ base: markdownLanguage }),
          themeCompartment.of([
            syntaxHighlighting(untrack(() => props.dark) ? markdownHighlightDark : markdownHighlight),
            fontTheme(
              untrack(() => props.fontFamily),
              untrack(() => props.fontSize),
              untrack(() => props.lineHeight),
              untrack(() => props.dark) ?? false,
            ),
          ]),
          searchHighlight,
          protocolTooltip,
          placeholder("开始写作…"),
          keymap.of([
            ...defaultKeymap,
            ...historyKeymap,
            indentWithTab,
            {
              key: "Mod-b",
              run: () => {
                toggleWrap("**");
                return true;
              },
            },
            {
              key: "Mod-i",
              run: () => {
                toggleWrap("*");
                return true;
              },
            },
            {
              key: "Mod-f",
              run: () => {
                openSearch();
                return true;
              },
            },
            {
              key: "Escape",
              run: () => {
                if (showSearch()) {
                  closeSearch();
                  return true;
                }
                return false;
              },
            },
          ]),
          EditorView.updateListener.of((update) => {
            if (!update.docChanged) return;
            const value = update.state.doc.toString();
            props.onChange(value);
            if (query()) {
              window.clearTimeout(searchTimer);
              searchTimer = window.setTimeout(() => recompute(), 200);
            }
          }),
        ],
      }),
    });

    bridge.insertText = (text: string) => {
      if (!view) return;
      const selection = view.state.selection.main;
      view.dispatch({
        changes: { from: selection.from, to: selection.to, insert: text },
        selection: { anchor: selection.from + text.length },
        scrollIntoView: true,
      });
      view.focus();
    };
    bridge.wrapSelection = wrapSelection;
    bridge.toggleWrap = toggleWrap;
    bridge.linePrefix = applyLinePrefix;
    bridge.clearBlock = clearBlock;
    bridge.taskList = taskList;
    bridge.codeBlock = codeBlock;
    bridge.insertBlock = insertBlock;
    bridge.undo = () => {
      if (view) historyUndo(view);
    };
    bridge.redo = () => {
      if (view) historyRedo(view);
    };
    bridge.selectAll = () => {
      if (!view) return;
      view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
      view.focus();
    };
    bridge.selectedText = () => {
      if (!view) return "";
      const selection = view.state.selection.main;
      return view.state.sliceDoc(selection.from, selection.to);
    };
    bridge.replaceSelection = (text: string) => {
      if (!view) return;
      const selection = view.state.selection.main;
      view.dispatch({
        changes: { from: selection.from, to: selection.to, insert: text },
        selection: { anchor: selection.from + text.length },
      });
    };
    bridge.indent = () => {
      if (view) indentMore(view);
    };
    bridge.outdent = () => {
      if (view) indentLess(view);
    };
    bridge.focus = () => view?.focus();
    bridge.openSearch = openSearch;
    bridge.formatState = readFormatState;
    bridge.jumpToLine = (line: number) => {
      if (!view) return;
      const doc = view.state.doc;
      const lineNumber = Math.min(Math.max(1, line + 1), doc.lines);
      const lineInfo = doc.line(lineNumber);
      view.dispatch({ selection: { anchor: lineInfo.from }, scrollIntoView: true });
      view.focus();
    };
  }

  // 切换 tab 时重建编辑器（单实例，够轻量）
  createEffect(() => {
    props.tabId;
    buildEditor();
  });

  // 外部（如批量替换网络图片链接）改写内容时同步进来
  createEffect(() => {
    const content = props.content;
    if (!view) return;
    if (view.state.doc.toString() === content) return;
    const selection = view.state.selection.main;
    const anchor = Math.min(selection.anchor, content.length);
    const head = Math.min(selection.head, content.length);
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: content },
      selection: { anchor, head },
    });
  });

  // 字体 / 字号 / 行高 / 深浅主题变化即时应用
  createEffect(() => {
    const family = props.fontFamily;
    const size = props.fontSize;
    const line = props.lineHeight;
    const dark = props.dark ?? false;
    if (!view) return;
    view.dispatch({
      effects: themeCompartment.reconfigure([
        syntaxHighlighting(dark ? markdownHighlightDark : markdownHighlight),
        fontTheme(family, size, line, dark),
      ]),
    });
  });

  onCleanup(() => {
    window.clearTimeout(searchTimer);
    view?.destroy();
    view = null;
  });

  return (
    <div class="source-wrap">
      <Show when={showSearch()}>
        <div class="searchbar">
          <input
            ref={inputRef}
            class="search-input"
            value={query()}
            placeholder="在当前文档中查找"
            onInput={(event) => {
              setQuery(event.currentTarget.value);
              recompute();
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                if (count() === 0) recompute();
                step(event.shiftKey ? -1 : 1);
              } else if (event.key === "Escape") {
                event.preventDefault();
                closeSearch();
              }
            }}
          />
          <span class="search-count">{count() === 0 ? "0/0" : `${hitIndex() + 1}/${count()}`}</span>
          <button class="icon-btn" title="上一个 (Shift+Enter)" onClick={() => step(-1)}>
            ↑
          </button>
          <button class="icon-btn" title="下一个 (Enter)" onClick={() => step(1)}>
            ↓
          </button>
          <button class="icon-btn" title="关闭 (Esc)" onClick={closeSearch}>
            ✕
          </button>
        </div>
      </Show>
      <div class="cm-host" ref={host} />
    </div>
  );
}

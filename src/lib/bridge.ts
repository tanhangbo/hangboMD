import type { FormatState } from "./formatState";

export interface EditorBridge {
  /** 在当前光标处插入文本（源码视图） */
  insertText(text: string): void;
  /** 用 before/after 包裹选中内容；无选区时插入一对标记并把光标放在中间 */
  wrapSelection(before: string, after?: string): void;
  /** 包 / 取消包一对行内标记（**、*、~~、`）：已经包着就拆掉 */
  toggleWrap(mark: string): void;
  /** 对选中的每一行切换行首标记（#、>、-、1.） */
  linePrefix(prefix: string): void;
  /** 去掉选中行开头的标题 / 引用 / 列表标记，变回正文 */
  clearBlock(): void;
  /** 选中行切换任务清单（- [ ] ） */
  taskList(): void;
  /** 选区内包成代码块（围栏） */
  codeBlock(): void;
  /** 插入一个独立段落（自动补齐前后空行） */
  insertBlock(text: string): void;
  /** 选区整体增加 / 减少一级缩进 */
  indent(): void;
  outdent(): void;
  undo(): void;
  redo(): void;
  selectAll(): void;
  /** 当前选区文本（无选区返回空串） */
  selectedText(): string;
  /** 用文本替换当前选区 */
  replaceSelection(text: string): void;
  focus(): void;
  openSearch(): void;
  /** 跳转到某一行（0 基） */
  jumpToLine(line: number): void;
  /** 跳转到预览里的某个标题 */
  jumpToHeading(text: string): void;
  /** 光标处的样式（工具栏高亮用） */
  formatState(): FormatState;
}

const noop = () => {};

const EMPTY = {
  heading: 0,
  quote: false,
  ul: false,
  ol: false,
  task: false,
  bold: false,
  italic: false,
  strike: false,
  code: false,
  link: false,
  codeBlock: false,
};

export const bridge: EditorBridge = {
  insertText: noop,
  wrapSelection: noop,
  toggleWrap: noop,
  linePrefix: noop,
  clearBlock: noop,
  taskList: noop,
  codeBlock: noop,
  insertBlock: noop,
  indent: noop,
  outdent: noop,
  undo: noop,
  redo: noop,
  selectAll: noop,
  selectedText: () => "",
  replaceSelection: noop,
  focus: noop,
  openSearch: noop,
  jumpToLine: noop,
  jumpToHeading: noop,
  formatState: () => EMPTY,
};

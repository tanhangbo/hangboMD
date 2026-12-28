import type { FormatState } from "./formatState";

/**
 * 富文本编辑模式（编辑模式）对外的统一入口。
 * RichEditor 挂载时把自己注册进来，工具栏 / 菜单动作据此落笔，
 * 未处于编辑模式时拿到的是 null。
 */
export interface RichEditorHandle {
  /** 执行浏览器内置编辑命令（bold / italic / undo / insertUnorderedList…） */
  exec(command: string, value?: string): void;
  /** 选区包成行内代码 */
  wrapCode(): void;
  /** 选区包成删除线 */
  toggleStrike(): void;
  /** 选区变成链接 */
  makeLink(): void;
  /** 当前段变块级元素（blockquote / 段落 / 一到六级标题） */
  formatBlock(tag: "blockquote" | "p" | "h1" | "h2" | "h3" | "h4" | "h5" | "h6"): void;
  /** 列表切换 */
  toggleList(kind: "ul" | "ol"): void;
  /** 任务清单：不在列表里就先包成列表，已在列表里就切勾选框 */
  toggleTask(): void;
  /** 选区包成代码块 */
  codeBlock(): void;
  /** 缩进 / 反缩进 */
  indent(direction: "in" | "out"): void;
  /** 插入 markdown 片段（表格、分隔线、图片、附件…） */
  insertMarkdown(md: string): void;
  selectedText(): string;
  selectAll(): void;
  focus(): void;
  jumpToHeading(text: string): void;
  /** 光标处的样式（工具栏高亮用） */
  formatState(): FormatState;
}

let handle: RichEditorHandle | null = null;

export function registerRichEditor(next: RichEditorHandle): () => void {
  handle = next;
  return () => {
    if (handle === next) handle = null;
  };
}

export function richEditor(): RichEditorHandle | null {
  return handle;
}

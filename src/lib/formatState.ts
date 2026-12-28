/**
 * 工具栏要显示的「当前光标处是什么样式」。
 * 源码视图按行首标记 + 选区两侧的符号推断，编辑模式（Milkdown/ProseMirror）
 * 直接从文档状态里取，两边最后都归到这一个结构上，按钮高亮才不会各写一套。
 */
export interface FormatState {
  /** 0 = 正文，1..6 = 一到六级标题 */
  heading: number;
  quote: boolean;
  ul: boolean;
  ol: boolean;
  task: boolean;
  bold: boolean;
  italic: boolean;
  strike: boolean;
  /** 行内代码 */
  code: boolean;
  link: boolean;
  /** 代码块（``` 围栏） */
  codeBlock: boolean;
}

export const EMPTY_FORMAT: FormatState = {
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

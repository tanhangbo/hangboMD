import { For, type JSX } from "solid-js";
import { icons } from "./Toolbar";
import type { FormatState } from "../lib/formatState";

interface Props {
  format: () => FormatState;
  onAction: (id: string) => void;
}

const HEADINGS = [
  { value: 0, label: "正文" },
  { value: 1, label: "标题 1" },
  { value: 2, label: "标题 2" },
  { value: 3, label: "标题 3" },
  { value: 4, label: "标题 4" },
  { value: 5, label: "标题 5" },
  { value: 6, label: "标题 6" },
];

/** 工具栏按钮：mousedown 先 preventDefault，避免把编辑区焦点抢走、选区丢掉 */
function SBtn(props: {
  icon?: JSX.Element;
  title: string;
  on?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      class="sb-btn"
      classList={{ on: !!props.on }}
      title={props.title}
      disabled={props.disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => props.onClick?.()}
    >
      {props.icon}
    </button>
  );
}

/**
 * 样式工具栏（参考 Obsidian 的格式工具条）：
 * 段落样式、行内样式、块级样式、插入类都放在一条上，不用再翻菜单。
 * 高亮状态由当前视图回读（源码视图读行首标记，编辑模式读 ProseMirror 状态）。
 */
export default function StyleBar(props: Props) {
  const st = () => props.format();

  return (
    <div class="stylebar" role="toolbar" aria-label="样式工具栏">
      <div class="sb-grp">
        <SBtn title="撤销 Ctrl+Z" icon={icons.undo} onClick={() => props.onAction("edit.undo")} />
        <SBtn title="重做 Ctrl+Y" icon={icons.redo} onClick={() => props.onAction("edit.redo")} />
      </div>

      <span class="sb-sep" />

      <div class="sb-grp">
        <div class="sb-select-wrap">
          <select
            class="sb-select"
            title="段落样式"
            value={String(st().heading)}
            onChange={(event) => {
              const level = Number(event.currentTarget.value);
              props.onAction(level === 0 ? "fmt.p" : `fmt.h${level}`);
            }}
          >
            <For each={HEADINGS}>
              {(item) => <option value={String(item.value)}>{item.label}</option>}
            </For>
          </select>
          <span class="sb-caret">▾</span>
        </div>
      </div>

      <span class="sb-sep" />

      <div class="sb-grp">
        <SBtn title="加粗 Ctrl+B" icon={icons.bold} on={st().bold} onClick={() => props.onAction("fmt.bold")} />
        <SBtn title="斜体 Ctrl+I" icon={icons.italic} on={st().italic} onClick={() => props.onAction("fmt.italic")} />
        <SBtn title="删除线" icon={icons.strike} on={st().strike} onClick={() => props.onAction("fmt.strike")} />
        <SBtn title="行内代码" icon={icons.code} on={st().code} onClick={() => props.onAction("fmt.code")} />
      </div>

      <span class="sb-sep" />

      <div class="sb-grp">
        <SBtn title="引用" icon={icons.quote} on={st().quote} onClick={() => props.onAction("fmt.quote")} />
        <SBtn title="无序列表" icon={icons.ul} on={st().ul} onClick={() => props.onAction("fmt.ul")} />
        <SBtn title="有序列表" icon={icons.ol} on={st().ol} onClick={() => props.onAction("fmt.ol")} />
        <SBtn title="任务清单" icon={icons.task} on={st().task} onClick={() => props.onAction("fmt.task")} />
        <SBtn title="增加缩进" icon={icons.indent} onClick={() => props.onAction("fmt.indent")} />
        <SBtn title="减少缩进" icon={icons.outdent} onClick={() => props.onAction("fmt.outdent")} />
      </div>

      <span class="sb-sep" />

      <div class="sb-grp">
        <SBtn title="链接 Ctrl+K" icon={icons.link} on={st().link} onClick={() => props.onAction("fmt.link")} />
        <SBtn title="插入图片" icon={icons.image} onClick={() => props.onAction("insert.image")} />
        <SBtn title="插入表格" icon={icons.table} onClick={() => props.onAction("fmt.table")} />
        <SBtn title="代码块" icon={icons.codeblock} on={st().codeBlock} onClick={() => props.onAction("fmt.codeblock")} />
        <SBtn title="分隔线" icon={icons.hr} onClick={() => props.onAction("fmt.hr")} />
      </div>

      <span class="sb-sep" />

      <div class="sb-grp">
        <SBtn title="查找 Ctrl+F" icon={icons.search} onClick={() => props.onAction("doc.search")} />
      </div>
    </div>
  );
}

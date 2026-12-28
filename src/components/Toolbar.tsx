import { JSX, Show } from "solid-js";
import type { ViewMode } from "../stores/app";

interface Props {
  hasTab: boolean;
  canFormat: boolean;
  view: ViewMode | null;
  tabsCount: number;
  onAction: (id: string) => void;
  onView: (view: ViewMode) => void;
}

const I = (strokeWidth: number, children: JSX.Element) => (
  <svg
    class="tb-icon"
    viewBox="0 0 16 16"
    width="16"
    height="16"
    fill="none"
    stroke="currentColor"
    stroke-width={strokeWidth + 0.15}
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    {children}
  </svg>
);

/** 文本型图标（B / I / H1 / Aa）沿用系统字体，颜色跟着 currentColor */
const glyph = (
  text: string,
  size: number,
  opts: { weight?: number; italic?: boolean; family?: string; x?: number; y?: number } = {},
) => (
  <svg class="tb-icon" viewBox="0 0 16 16" width="16" height="16">
    <text
      x={opts.x ?? 8}
      y={opts.y ?? 8 + size * 0.36}
      text-anchor="middle"
      font-size={`${size}`}
      font-family={opts.family ?? "inherit"}
      font-weight={opts.weight ?? 400}
      font-style={opts.italic ? "italic" : "normal"}
      fill="currentColor"
    >
      {text}
    </text>
  </svg>
);

export const icons: Record<string, JSX.Element> = {
  new: I(
    1.3,
    <>
      <path d="M10.2 2.6H4.4a1.6 1.6 0 0 0-1.6 1.6v9.2a1.6 1.6 0 0 0 1.6 1.6h3.4" />
      <path d="M11.8 9.4v4.6M9.5 11.7h4.6" />
    </>,
  ),
  open: I(
    1.3,
    <>
      <path d="M2.2 13V4.4a1.3 1.3 0 0 1 1.3-1.3h3.1l1.3 1.7h4.4a1.3 1.3 0 0 1 1.3 1.3V13" />
      <path d="M2.2 13h11.6" />
    </>,
  ),
  save: I(
    1.3,
    <>
      <path d="M8 2.6v7.3M4.9 7l3.1 3.1 3.1-3.1" />
      <path d="M2.6 11.9v1.1a1.4 1.4 0 0 0 1.4 1.4h8a1.4 1.4 0 0 0 1.4-1.4v-1.1" />
    </>,
  ),
  undo: I(
    1.35,
    <>
      <path d="M4.7 5.4H10a3.9 3.9 0 0 1 0 7.8H6.4" />
      <path d="M7.3 2.8 4.5 5.4l2.8 2.6" />
    </>,
  ),
  redo: I(
    1.35,
    <>
      <path d="M11.3 5.4H6a3.9 3.9 0 0 0 0 7.8h3.6" />
      <path d="M8.7 2.8 11.5 5.4 8.7 8" />
    </>,
  ),
  bold: glyph("B", 12, { weight: 700 }),
  italic: glyph("I", 12, { italic: true, family: "Georgia, 'Times New Roman', serif" }),
  strike: (
    <svg class="tb-icon" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor">
      <path d="M3.6 8h8.8" stroke-width="1.4" stroke-linecap="round" />
      <path d="M10.6 5.3a3 3 0 0 0-2.5-1.1C6.5 4.2 5.4 5 5.4 6.1c0 .7.4 1.2 1 1.6" stroke-width="1.4" stroke-linecap="round" />
      <path d="M5.4 10.3a3.2 3.2 0 0 0 2.7 1.4c1.7 0 2.8-.8 2.8-2 0-.6-.3-1-.8-1.4" stroke-width="1.4" stroke-linecap="round" />
    </svg>
  ),
  task: I(
    1.3,
    <>
      <rect x="2.2" y="3.6" width="5.2" height="5.2" rx="1.2" />
      <path d="m3.6 6.2 1 1 1.6-2" />
      <path d="M9.8 5.1h4M9.8 10.9h4" />
    </>,
  ),
  code: I(
    1.35,
    <>
      <path d="M5.7 4.3 2.6 8l3.1 3.7" />
      <path d="M10.3 4.3 13.4 8l-3.1 3.7" />
    </>,
  ),
  codeblock: I(
    1.3,
    <>
      <rect x="2.1" y="2.8" width="11.8" height="10.4" rx="1.6" />
      <path d="M2.1 5.6h11.8" opacity=".55" />
      <path d="m6.4 8.2-1.5 1.6 1.5 1.6M9.6 8.2l1.5 1.6-1.5 1.6" />
    </>,
  ),
  quote: glyph("”", 15, { family: "Georgia, 'Times New Roman', serif", y: 12.4 }),
  h1: glyph("H1", 9.2, { weight: 600, family: "inherit", y: 11.6 }),
  h2: glyph("H2", 9.2, { weight: 600, family: "inherit", y: 11.6 }),
  ul: I(
    1.2,
    <>
      <path d="M5.8 4.1h7.9M5.8 8h7.9M5.8 11.9h7.9" />
      <circle cx="2.7" cy="4.1" r="1.05" fill="currentColor" stroke="none" />
      <circle cx="2.7" cy="8" r="1.05" fill="currentColor" stroke="none" />
      <circle cx="2.7" cy="11.9" r="1.05" fill="currentColor" stroke="none" />
    </>,
  ),
  ol: I(
    1.2,
    <>
      <path d="M6 4.1h7.7M6 8h7.7M6 11.9h7.7" />
      <text x="2.4" y="5.6" text-anchor="middle" font-size="5.4" font-weight="600" fill="currentColor">
        1
      </text>
      <text x="2.4" y="9.5" text-anchor="middle" font-size="5.4" font-weight="600" fill="currentColor">
        2
      </text>
      <text x="2.4" y="13.4" text-anchor="middle" font-size="5.4" font-weight="600" fill="currentColor">
        3
      </text>
    </>,
  ),
  indent: I(
    1.3,
    <>
      <path d="M8.4 4.2h5.4M8.4 8h5.4M8.4 11.8h5.4" opacity=".55" />
      <path d="M2.3 3.4v9.2" />
      <path d="m4.6 5 2.4 3-2.4 3" />
    </>,
  ),
  outdent: I(
    1.3,
    <>
      <path d="M8.4 4.2h5.4M8.4 8h5.4M8.4 11.8h5.4" opacity=".55" />
      <path d="M2.3 3.4v9.2" />
      <path d="m7 5-2.4 3 2.4 3" />
    </>,
  ),
  link: I(
    1.3,
    <>
      <path d="M6.6 9.4a2.6 2.6 0 0 0 3.7 0l1.5-1.5a2.6 2.6 0 0 0-3.7-3.7l-.6.6" />
      <path d="M9.4 6.6a2.6 2.6 0 0 0-3.7 0L4.2 8.1a2.6 2.6 0 0 0 3.7 3.7l.6-.6" />
    </>,
  ),
  image: I(
    1.3,
    <>
      <rect x="2.1" y="3.2" width="11.8" height="9.6" rx="1.4" />
      <circle cx="5.5" cy="6.5" r="1.05" />
      <path d="m2.6 11.9 3.5-3.5 2.4 2.3 2.3-2.5 2.4 2.5" />
    </>,
  ),
  table: I(
    1.3,
    <>
      <rect x="2.1" y="3.2" width="11.8" height="9.6" rx="1.4" />
      <path d="M2.1 7.9h11.8M6.4 3.2v9.6M10.4 3.2v9.6" />
    </>,
  ),
  hr: I(
    1.35,
    <>
      <path d="M2.6 4.3h10.8" opacity=".45" />
      <path d="M2.6 8h10.8" />
      <path d="M2.6 11.7h10.8" opacity=".45" />
    </>,
  ),
  search: I(
    1.35,
    <>
      <circle cx="7" cy="7" r="4.1" />
      <path d="m10.1 10.1 3.4 3.4" />
    </>,
  ),
  word: glyph("Aa", 8.8, { family: "inherit", y: 11.2 }),
  cache: I(
    1.3,
    <>
      <rect x="2.3" y="3.4" width="11.4" height="9.2" rx="1.4" />
      <path d="M4.7 3.4v9.2" opacity=".5" />
      <path d="M6.7 6.6h5.4M6.7 9.1h3.6" />
    </>,
  ),
};

export function Btn(props: {
  icon?: JSX.Element;
  title: string;
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      class="tb-btn"
      title={props.title}
      disabled={props.disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => props.onClick?.()}
    >
      {props.icon}
    </button>
  );
}

/** 格式工具条：标题栏「Aa」弹层里用，横向排列、可换行 */
export default function FormatBar(props: {
  hasTab: boolean;
  canFormat: boolean;
  onAction: (id: string) => void;
}) {
  const off = () => !props.hasTab || !props.canFormat;
  return (
    <div class="format-bar">
      <div class="fb-group">
        <Btn title="加粗 Ctrl+B" icon={icons.bold} disabled={off()} onClick={() => props.onAction("fmt.bold")} />
        <Btn title="斜体 Ctrl+I" icon={icons.italic} disabled={off()} onClick={() => props.onAction("fmt.italic")} />
        <Btn title="行内代码" icon={icons.code} disabled={off()} onClick={() => props.onAction("fmt.code")} />
        <Btn title="引用" icon={icons.quote} disabled={off()} onClick={() => props.onAction("fmt.quote")} />
      </div>
      <div class="fb-sep" />
      <div class="fb-group">
        <Btn title="一级标题" icon={icons.h1} disabled={off()} onClick={() => props.onAction("fmt.h1")} />
        <Btn title="二级标题" icon={icons.h2} disabled={off()} onClick={() => props.onAction("fmt.h2")} />
      </div>
      <div class="fb-sep" />
      <div class="fb-group">
        <Btn title="无序列表" icon={icons.ul} disabled={off()} onClick={() => props.onAction("fmt.ul")} />
        <Btn title="有序列表" icon={icons.ol} disabled={off()} onClick={() => props.onAction("fmt.ol")} />
        <Btn title="增加缩进" icon={icons.indent} disabled={off()} onClick={() => props.onAction("fmt.indent")} />
        <Btn title="减少缩进" icon={icons.outdent} disabled={off()} onClick={() => props.onAction("fmt.outdent")} />
      </div>
      <div class="fb-sep" />
      <div class="fb-group">
        <Btn title="链接" icon={icons.link} disabled={off()} onClick={() => props.onAction("fmt.link")} />
        <Btn title="插入图片" icon={icons.image} disabled={off()} onClick={() => props.onAction("insert.image")} />
        <Btn title="插入表格" icon={icons.table} disabled={off()} onClick={() => props.onAction("fmt.table")} />
        <Btn title="分隔线" icon={icons.hr} disabled={off()} onClick={() => props.onAction("fmt.hr")} />
      </div>
    </div>
  );
}

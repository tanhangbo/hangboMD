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

const I = (children: any) => (
  <svg class="tb-icon" viewBox="0 0 16 16" width="16" height="16">
    {children}
  </svg>
);

const glyph = (
  text: string,
  size: number,
  opts: { weight?: number; italic?: boolean; fill?: string; family?: string; x?: number } = {},
) => (
  I(
    <text
      x={opts.x ?? 8}
      y={8 + size * 0.36}
      text-anchor="middle"
      font-size={`${size}`}
      font-family={opts.family ?? "Georgia, 'Times New Roman', serif"}
      font-weight={opts.weight ?? 400}
      font-style={opts.italic ? "italic" : "normal"}
      fill={opts.fill ?? "#1f1f1f"}
    >
      {text}
    </text>,
  )
);

const icons: Record<string, any> = {
  new: I(
    <>
      <path d="M3.1 1.4h6.2l3.4 3.4v9.7H3.1z" fill="#fff" stroke="#4a4a4a" />
      <path d="M9.3 1.4v3.4h3.4" fill="#dfe3e7" stroke="#4a4a4a" />
      <path d="M4.9 7.4h5.9M4.9 9.3h5.9M4.9 11.2h3.4" stroke="#9aa3ae" stroke-width=".9" />
      <circle cx="12.4" cy="12.6" r="2.7" fill="#2f7ec4" stroke="#1f5e97" />
      <path d="M12.4 11.2v2.8M11 12.6h2.8" stroke="#fff" stroke-width=".9" />
    </>,
  ),
  open: I(
    <>
      <path d="M1.4 12.7V3.8h4.4l1.2 1.6h7.6v7.3z" fill="#e0ae37" stroke="#8a6a20" />
      <path d="M4.8 6.2h8.2v6.5H4.8z" fill="#fff" stroke="#8f959c" stroke-width=".9" />
      <path d="M6 8.2h5.8M6 9.9h5.8M6 11.6h3.6" stroke="#b4bbc2" stroke-width=".7" />
      <path d="M1.8 9.3h12.4v3.4H1.8z" fill="#ffd264" stroke="#8a6a20" stroke-width=".9" />
      <path d="M2.6 10.4h6.2" stroke="#fff" stroke-opacity=".55" stroke-width=".7" />
    </>,
  ),
  save: I(
    <>
      <rect x="2.1" y="2.1" width="11.8" height="11.8" fill="#eef2f6" stroke="#4a4a4a" />
      <rect x="4.7" y="2.1" width="6.6" height="4.4" fill="#a9bccd" stroke="#4a4a4a" />
      <rect x="3.5" y="9.4" width="9" height="4.5" fill="#fff" stroke="#939ba3" stroke-width=".9" />
      <path d="M5.2 11h5.6M5.2 12.6h5.6" stroke="#b6bdc4" stroke-width=".8" />
    </>,
  ),
  undo: I(
    <>
      <path d="M13.2 9.6a5.4 5.4 0 0 0-10.1-2" fill="none" stroke="#2f7ec4" stroke-width="1.6" />
      <path d="M2.6 3.2l1.3 3.7 3.6-.9" fill="none" stroke="#2f7ec4" stroke-width="1.4" />
    </>,
  ),
  redo: I(
    <>
      <path d="M2.8 9.6a5.4 5.4 0 0 1 10.1-2" fill="none" stroke="#2f7ec4" stroke-width="1.6" />
      <path d="M13.4 3.2l-1.3 3.7-3.6-.9" fill="none" stroke="#2f7ec4" stroke-width="1.4" />
    </>,
  ),
  bold: glyph("B", 12.5, { weight: 700 }),
  italic: glyph("I", 12.5, { italic: true, family: "Georgia, 'Times New Roman', serif" }),
  code: I(
    <>
      <path d="M5.7 4.3 2.5 8l3.2 3.7" fill="none" stroke="#2f7ec4" stroke-width="1.7" />
      <path d="M10.3 4.3 13.5 8l-3.2 3.7" fill="none" stroke="#2f7ec4" stroke-width="1.7" />
    </>,
  ),
  quote: I(
    <>
      <text x="8" y="12.2" text-anchor="middle" font-size="15" font-family="Georgia, 'Times New Roman', serif" fill="#3f4c5a">
        “”
      </text>
      <path d="M1.6 12.9h12.8" stroke="#c2c8ce" stroke-width=".9" />
    </>,
  ),
  h1: I(
    <>
      <text x="4" y="11.8" font-size="11.5" font-weight="700" font-family="'Segoe UI', Arial" fill="#1f1f1f">
        H
      </text>
      <text x="11.6" y="8.6" font-size="7" font-weight="700" font-family="'Segoe UI', Arial" fill="#2f7ec4">
        1
      </text>
    </>,
  ),
  h2: I(
    <>
      <text x="4" y="11.8" font-size="11.5" font-weight="700" font-family="'Segoe UI', Arial" fill="#1f1f1f">
        H
      </text>
      <text x="11.8" y="8.6" font-size="7" font-weight="700" font-family="'Segoe UI', Arial" fill="#2f7ec4">
        2
      </text>
    </>,
  ),
  ul: I(
    <>
      <circle cx="2.9" cy="4.2" r="1.4" fill="#2f7ec4" />
      <circle cx="2.9" cy="8" r="1.4" fill="#2f7ec4" />
      <circle cx="2.9" cy="11.8" r="1.4" fill="#2f7ec4" />
      <path d="M5.9 4.2h8.1M5.9 8h8.1M5.9 11.8h8.1" stroke="#3c3c3c" stroke-width="1.1" />
    </>,
  ),
  ol: I(
    <>
      <path d="M5.9 4.2h8.1M5.9 8h8.1M5.9 11.8h8.1" stroke="#3c3c3c" stroke-width="1.1" />
      <text x="2.5" y="6.2" text-anchor="middle" font-size="5.6" font-weight="700" font-family="'Segoe UI', Arial" fill="#2f7ec4">
        1
      </text>
      <text x="2.5" y="10" text-anchor="middle" font-size="5.6" font-weight="700" font-family="'Segoe UI', Arial" fill="#2f7ec4">
        2
      </text>
      <text x="2.5" y="13.8" text-anchor="middle" font-size="5.6" font-weight="700" font-family="'Segoe UI', Arial" fill="#2f7ec4">
        3
      </text>
    </>,
  ),
  indent: I(
    <>
      <path d="M7.6 4.2h6.8M7.6 8h6.8M7.6 11.8h6.8" stroke="#7f868d" stroke-width="1.05" />
      <path d="M1.9 3.4v9.2" stroke="#2f7ec4" stroke-width="1.2" />
      <path d="M4.4 4.8 7.4 8l-3 3.2-1.4-1.4 1.6-1.8-1.6-1.8z" fill="#2f7ec4" />
    </>,
  ),
  outdent: I(
    <>
      <path d="M7.6 4.2h6.8M7.6 8h6.8M7.6 11.8h6.8" stroke="#7f868d" stroke-width="1.05" />
      <path d="M1.9 3.4v9.2" stroke="#2f7ec4" stroke-width="1.2" />
      <path d="M7.4 4.8 4.4 8l3 3.2 1.4-1.4-1.6-1.8 1.6-1.8z" fill="#2f7ec4" />
    </>,
  ),
  link: I(
    <>
      <path d="M6.4 9.6l3.2-3.2" stroke="#2f7ec4" stroke-width="1.4" />
      <path
        d="M6.2 11.3l-.8.8a2.4 2.4 0 0 1-3.4-3.4l2.4-2.4a2.4 2.4 0 0 1 3.4 0"
        fill="none"
        stroke="#2f7ec4"
        stroke-width="1.5"
      />
      <path
        d="M9.8 4.7l.8-.8a2.4 2.4 0 0 1 3.4 3.4l-2.4 2.4a2.4 2.4 0 0 1-3.4 0"
        fill="none"
        stroke="#2f7ec4"
        stroke-width="1.5"
      />
    </>,
  ),
  image: I(
    <>
      <rect x="1.6" y="3.2" width="12.8" height="9.6" fill="#bfdaf0" stroke="#4a4a4a" />
      <circle cx="5.2" cy="6" r="1.15" fill="#ffd84a" stroke="#d9a826" stroke-width=".7" />
      <path d="M1.6 12.8l3.9-4.5 2.8 2.5 2.7-3 3.4 3.6v1.4z" fill="#6fa84a" />
      <path d="M1.6 12.8l3.9-4.5 2.8 2.5 2.7-3 3.4 3.6" fill="none" stroke="#3f6f2c" stroke-width=".6" />
    </>,
  ),
  table: I(
    <>
      <rect x="1.6" y="3.2" width="12.8" height="9.6" fill="#fff" stroke="#4a4a4a" />
      <rect x="2.1" y="3.7" width="11.8" height="2.4" fill="#c8dcf0" stroke="none" />
      <path d="M1.6 8.6h12.8M6.2 3.2v9.6M10.2 3.2v9.6" stroke="#8f979f" stroke-width="1" />
    </>,
  ),
  hr: I(
    <>
      <path d="M2.4 4.4h11.2M2.4 11.6h11.2" stroke="#c8ced4" stroke-width="1" />
      <path d="M1.6 8h12.8" stroke="#3c3c3c" stroke-width="1.8" />
    </>,
  ),
  search: I(
    <>
      <circle cx="6.6" cy="6.6" r="4.2" fill="#e6f0fb" stroke="#3c3c3c" stroke-width="1.3" />
      <path d="M9.8 9.8l4 4" stroke="#5f666d" stroke-width="1.9" />
      <path d="M5.1 4.7a2.6 2.6 0 0 1 1.5-.9" fill="none" stroke="#fff" stroke-width="1.1" />
    </>,
  ),
  word: I(
    <>
      <text x="8" y="11.6" text-anchor="middle" font-size="9.4" font-family="Georgia, 'Times New Roman', serif" fill="#1f1f1f">
        Aa
      </text>
    </>,
  ),
  cache: I(
    <>
      <rect x="1.6" y="5" width="12.8" height="8.6" fill="#f5c542" stroke="#8a6a20" />
      <rect x="1.6" y="2.5" width="12.8" height="2.7" fill="#ffd97a" stroke="#8a6a20" />
      <rect x="3" y="7.3" width="2.3" height="4.6" fill="#fff" stroke="#c79a2c" stroke-width=".9" />
      <path d="M7 7.9h6.2M7 9.9h6.2M7 11.9h4.2" stroke="#fff" stroke-opacity=".55" stroke-width=".9" />
    </>,
  ),
};

function Btn(props: {
  icon: string;
  title: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      class="tb-btn"
      title={props.title}
      disabled={props.disabled}
      onClick={props.onClick}
    >
      {icons[props.icon]}
    </button>
  );
}

export default function Toolbar(props: Props) {
  const fmt = () => props.canFormat;
  return (
    <div class="toolbar">
      <div class="tb-group">
        <Btn icon="new" title="新建 (Ctrl+N)" onClick={() => props.onAction("file.new")} />
        <Btn icon="open" title="打开文件 (Ctrl+O)" onClick={() => props.onAction("file.open")} />
        <Btn
          icon="save"
          title="保存 (Ctrl+S)"
          disabled={!props.hasTab}
          onClick={() => props.onAction("file.save")}
        />
      </div>
      <div class="tb-sep" />
      <div class="tb-group">
        <Btn
          icon="undo"
          title="撤销 (Ctrl+Z)"
          disabled={!fmt()}
          onClick={() => props.onAction("edit.undo")}
        />
        <Btn
          icon="redo"
          title="重做 (Ctrl+Y)"
          disabled={!fmt()}
          onClick={() => props.onAction("edit.redo")}
        />
      </div>
      <div class="tb-sep" />
      <div class="tb-group">
        <Btn
          icon="bold"
          title="加粗 (Ctrl+B)"
          disabled={!fmt()}
          onClick={() => props.onAction("fmt.bold")}
        />
        <Btn
          icon="italic"
          title="斜体 (Ctrl+I)"
          disabled={!fmt()}
          onClick={() => props.onAction("fmt.italic")}
        />
        <Btn
          icon="code"
          title="行内代码"
          disabled={!fmt()}
          onClick={() => props.onAction("fmt.code")}
        />
        <Btn
          icon="quote"
          title="引用"
          disabled={!fmt()}
          onClick={() => props.onAction("fmt.quote")}
        />
      </div>
      <div class="tb-sep" />
      <div class="tb-group">
        <Btn
          icon="h1"
          title="一级标题"
          disabled={!fmt()}
          onClick={() => props.onAction("fmt.h1")}
        />
        <Btn
          icon="h2"
          title="二级标题"
          disabled={!fmt()}
          onClick={() => props.onAction("fmt.h2")}
        />
        <Btn
          icon="ul"
          title="无序列表"
          disabled={!fmt()}
          onClick={() => props.onAction("fmt.ul")}
        />
        <Btn
          icon="ol"
          title="有序列表"
          disabled={!fmt()}
          onClick={() => props.onAction("fmt.ol")}
        />
      </div>
      <div class="tb-sep" />
      <div class="tb-group">
        <Btn
          icon="outdent"
          title="减少缩进"
          disabled={!fmt()}
          onClick={() => props.onAction("fmt.outdent")}
        />
        <Btn
          icon="indent"
          title="增加缩进"
          disabled={!fmt()}
          onClick={() => props.onAction("fmt.indent")}
        />
        <Btn
          icon="link"
          title="插入链接"
          disabled={!fmt()}
          onClick={() => props.onAction("fmt.link")}
        />
        <Btn
          icon="image"
          title="插入图片"
          onClick={() => props.onAction("insert.image")}
        />
        <Btn
          icon="table"
          title="插入表格"
          disabled={!fmt()}
          onClick={() => props.onAction("fmt.table")}
        />
        <Btn
          icon="hr"
          title="插入分隔线"
          disabled={!fmt()}
          onClick={() => props.onAction("fmt.hr")}
        />
      </div>

      <div class="tb-right">
        <div class="view-switch">
          <button
            classList={{ "view-btn": true, active: props.view === "source" }}
            disabled={!props.hasTab}
            onClick={() => props.onView("source")}
          >
            源码
          </button>
          <button
            classList={{ "view-btn": true, active: props.view === "rich" }}
            disabled={!props.hasTab}
            onClick={() => props.onView("rich")}
            title="富文本编辑模式"
          >
            编辑
          </button>
          <button
            classList={{ "view-btn": true, active: props.view === "preview" }}
            disabled={!props.hasTab}
            onClick={() => props.onView("preview")}
          >
            预览
          </button>
          <button
            classList={{ "view-btn": true, active: props.view === "readonly" }}
            disabled={!props.hasTab}
            onClick={() => props.onView("readonly")}
          >
            只读
          </button>
        </div>
        <Show when={props.tabsCount > 0}>
          <span class="tb-hint">
            {props.tabsCount}/30
          </span>
        </Show>
        <Btn
          icon="search"
          title="文档内查找 (Ctrl+F)"
          disabled={props.view !== "source"}
          onClick={() => props.onAction("doc.search")}
        />
        <Btn icon="word" title="字体设置" onClick={() => props.onAction("app.settings")} />
        <Btn icon="cache" title="资源缓存" onClick={() => props.onAction("app.cache")} />
      </div>
    </div>
  );
}

export type ViewMode = "source" | "split" | "rich";
export type DocKind = "md" | "textpack";

export type ThemeId = "light" | "orange" | "green" | "dark";

export const THEMES: { id: ThemeId; label: string; swatch: string; dark: boolean }[] = [
  { id: "light", label: "浅灰", swatch: "#f6f6f8", dark: false },
  { id: "orange", label: "暖橙", swatch: "#e0722c", dark: false },
  { id: "green", label: "森林绿", swatch: "#2f7d54", dark: false },
  { id: "dark", label: "酷黑", swatch: "#1c1c1e", dark: true },
];

export interface Settings {
  /** 界面主题（只作用于窗口框架层，编辑区正文配色跟随深浅） */
  theme: ThemeId;
  srcFont: string;
  srcSize: number;
  srcLine: number;
  prevFont: string;
  prevSize: number;
  prevLine: number;
  /** 纸张视图：只有编辑模式按 Word 那样显示白纸 + 左右页边 + 阴影 */
  paper: boolean;
  /** 编辑模式纸张宽度（px），0 表示铺满 */
  paperWidth: number;
}

export interface TabState {
  id: string;
  path: string | null;
  kind: DocKind;
  content: string;
  /** 最近一次与磁盘一致的内容，用于判断 dirty */
  saved: string;
  view: ViewMode;
  /** textpack 内原始条目路径：cacheName -> entry */
  layout: Record<string, string>;
  /** 缓存资源原始文件名：cacheName -> name */
  names: Record<string, string>;
}

export const defaultSettings: Settings = {
  theme: "light",
  // 西文优先 Inter（随包分发，OFL 许可）；有 SF Pro（macOS）/苹方时优先用系统原生字形
  // 等宽栈里千万别混进 Inter（不是等宽字体，会让源码行对不齐）
  srcFont:
    '"SF Mono", "JetBrains Mono", "Cascadia Code", "Cascadia Mono", Consolas, "Sarasa Mono SC", monospace',
  srcSize: 14,
  srcLine: 1.65,
  // 拉丁用 Inter，汉字用随包的思源黑体（Noto Sans SC，同一套设计），macOS 上仍优先苹方
  prevFont:
    '"Inter", "SF Pro Text", -apple-system, "Segoe UI Variable Text", "PingFang SC", "Source Han Sans SC", "Noto Sans SC", "HarmonyOS Sans SC", "MiSans", "Microsoft YaHei UI", sans-serif',
  prevSize: 17,
  prevLine: 1.72,
  /** 默认铺满（和 Markra 一样的满幅白底），需要页边时再从「视图」里选窄/标准/宽 */
  paperWidth: 0,
  paper: true,
};

const STORAGE_KEY = "tpad.settings.v1";
/** 0.8.0 一次性迁移：老配置里的「标准 820」自动改成默认铺满 */
const MIGRATE_FULL_KEY = "tpad.settings.paperfull.v1";
/** 0.9.0 一次性迁移：老的「Segoe UI 16px」默认换成 Inter 排版，用户自己改过的字体不动 */
const MIGRATE_FONT_KEY = "tpad.settings.typeface.v1";
/** 1.0.0：把随包思源黑体插进已有字体栈（只换字体，字号行高不动） */
const MIGRATE_NOTO_KEY = "tpad.settings.notosans.v1";

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...defaultSettings };
    const parsed = JSON.parse(raw) as Partial<Settings>;
    const merged = { ...defaultSettings, ...parsed };
    let migrated = false;
    if (!localStorage.getItem(MIGRATE_FULL_KEY)) {
      localStorage.setItem(MIGRATE_FULL_KEY, "1");
      if (merged.paperWidth === 820) {
        merged.paperWidth = 0;
        migrated = true;
      }
    }
    if (!localStorage.getItem(MIGRATE_FONT_KEY)) {
      localStorage.setItem(MIGRATE_FONT_KEY, "1");
      if (merged.prevFont.includes('"Segoe UI"') && !merged.prevFont.includes("Inter")) {
        merged.prevFont = defaultSettings.prevFont;
        merged.prevSize = defaultSettings.prevSize;
        merged.prevLine = defaultSettings.prevLine;
        migrated = true;
      }
      if (merged.srcFont.includes("Cascadia Mono") && !merged.srcFont.includes("Inter")) {
        merged.srcFont = defaultSettings.srcFont;
        merged.srcSize = defaultSettings.srcSize;
        merged.srcLine = defaultSettings.srcLine;
        migrated = true;
      }
    }
    if (!localStorage.getItem(MIGRATE_NOTO_KEY)) {
      localStorage.setItem(MIGRATE_NOTO_KEY, "1");
      // 只把 Noto 插进“仍然是默认 Inter 栈”的配置里；
      // 用户自己改过的字体栈（如 Songti SC / Helvetica Neue）一律不动，
      // 否则每次升级都会把用户的选择悄悄覆盖回默认。
      if (!merged.prevFont.includes("Noto Sans SC") && merged.prevFont.includes('"Inter"')) {
        merged.prevFont = defaultSettings.prevFont;
        migrated = true;
      }
    }
    // 迁移结果必须写回：否则下次启动标记已存在、迁移被跳过，
    // 读到的还是旧值 —— 用户就会看到“改完字体重启又变回原来的”。
    if (migrated) persistSettings(merged);
    return merged;
  } catch {
    return { ...defaultSettings };
  }
}

export function persistSettings(settings: Settings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    /* 忽略：无痕模式等场景 */
  }
}

export const MAX_TABS = 30;

export type ViewMode = "source" | "split" | "rich";
export type DocKind = "md" | "textpack";

export interface Settings {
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
  srcFont: '"Cascadia Mono", "JetBrains Mono", Consolas, "Sarasa Mono SC", monospace',
  srcSize: 15,
  srcLine: 1.7,
  prevFont: '"Segoe UI", "Microsoft YaHei UI", "PingFang SC", system-ui, sans-serif',
  prevSize: 16,
  prevLine: 1.75,
  paper: true,
  paperWidth: 820,
};

const STORAGE_KEY = "tpad.settings.v1";

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...defaultSettings };
    const parsed = JSON.parse(raw) as Partial<Settings>;
    return { ...defaultSettings, ...parsed };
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

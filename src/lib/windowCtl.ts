/**
 * 自绘标题栏需要的窗口动作。
 * 浏览器 / demo 环境里没有 Tauri 内核，这里全部吞掉错误、保持 no-op，
 * 以免点一下标题栏就抛 unhandled rejection。
 */

type WinLike = {
  minimize: () => Promise<void>;
  toggleMaximize: () => Promise<void>;
  close: () => Promise<void>;
  startDragging: () => Promise<void>;
  isMaximized: () => Promise<boolean>;
};

let cached: WinLike | null | undefined;

async function current(): Promise<WinLike | null> {
  if (cached !== undefined) return cached;
  try {
    const mod = await import("@tauri-apps/api/window");
    cached = mod.getCurrentWindow() as unknown as WinLike;
  } catch {
    cached = null;
  }
  return cached;
}

async function run(fn: (win: WinLike) => Promise<unknown>) {
  try {
    const win = await current();
    if (win) await fn(win);
  } catch {
    /* demo / 浏览器环境，忽略 */
  }
}

export const winMinimize = () => run((win) => win.minimize());
export const winToggleMaximize = () => run((win) => win.toggleMaximize());
export const winClose = () => run((win) => win.close());
export const winStartDrag = () => run((win) => win.startDragging());

export async function winIsMaximized(): Promise<boolean> {
  try {
    const win = await current();
    if (!win) return false;
    return await win.isMaximized();
  } catch {
    return false;
  }
}

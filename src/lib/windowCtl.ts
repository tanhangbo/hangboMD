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
  outerPosition: () => Promise<{ x: number; y: number }>;
  outerSize: () => Promise<{ width: number; height: number }>;
  setPosition: (position: unknown) => Promise<void>;
  setSize: (size: unknown) => Promise<void>;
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

/** WKWebView 的 UA 里一定是 Macintosh；用它区分平台，不额外引插件 */
const isMac = () => typeof navigator !== "undefined" && /Mac/i.test(navigator.userAgent);

/** macOS 上「最大化」之前的窗口外框，还原时按它放回去 */
let macSaved: { x: number; y: number; width: number; height: number } | null = null;
/** macOS 上我们算出来的最大化目标框，用来判断当前是不是已经最大化 */
let macTarget: { x: number; y: number; width: number; height: number } | null = null;

/** 菜单栏高度（逻辑像素）：无边框窗口贴到 y=0 会钻到菜单栏底下，标题栏按钮就点不到了 */
const MAC_MENU_BAR = 25;

/**
 * macOS 的最大化：不走原生 toggleMaximize。
 * 无边框窗口（decorations: false）上原生 zoom 第一次调用常常什么都不做，
 * 表现就是「双击两次才最大化」。这里直接按当前显示器的可用区域算尺寸，一次到位。
 */
async function macToggleMaximize(win: WinLike) {
  const { currentMonitor, PhysicalSize, PhysicalPosition } = await import(
    "@tauri-apps/api/window"
  );
  const position = await win.outerPosition();
  const size = await win.outerSize();

  const zoomedOut =
    macTarget !== null &&
    Math.abs(size.width - macTarget.width) <= 2 &&
    Math.abs(size.height - macTarget.height) <= 2 &&
    Math.abs(position.x - macTarget.x) <= 2 &&
    Math.abs(position.y - macTarget.y) <= 2;

  if (zoomedOut && macSaved) {
    const back = macSaved;
    macSaved = null;
    macTarget = null;
    await win.setSize(new PhysicalSize(back.width, back.height));
    await win.setPosition(new PhysicalPosition(back.x, back.y));
    return;
  }

  const monitor = await currentMonitor();
  if (!monitor) {
    await win.toggleMaximize();
    return;
  }

  // Monitor 给的是整块屏幕，菜单栏那一条要自己让出来
  const scale = monitor.scaleFactor || 1;
  const inset = Math.round(MAC_MENU_BAR * scale);
  const target = {
    x: monitor.position.x,
    y: monitor.position.y + inset,
    width: monitor.size.width,
    height: Math.max(200, monitor.size.height - inset),
  };

  macSaved = { x: position.x, y: position.y, width: size.width, height: size.height };
  macTarget = target;
  await win.setPosition(new PhysicalPosition(target.x, target.y));
  await win.setSize(new PhysicalSize(target.width, target.height));
}

/**
 * 最大化 / 还原。
 * 注意别在 macOS 上「调用两次 toggleMaximize」——第一次真生效、第二次又还原回来，
 * 看上去就像点了没反应。
 */
export async function winToggleMaximize() {
  try {
    const win = await current();
    if (!win) return;
    if (isMac()) await macToggleMaximize(win);
    else await win.toggleMaximize();
  } catch {
    /* 忽略 */
  }
}

export const winMinimize = () => run((win) => win.minimize());
export const winClose = () => run((win) => win.close());
export const winStartDrag = () => run((win) => win.startDragging());

export async function winIsMaximized(): Promise<boolean> {
  try {
    const win = await current();
    if (!win) return false;
    if (isMac() && macTarget) return true;
    return await win.isMaximized();
  } catch {
    return false;
  }
}

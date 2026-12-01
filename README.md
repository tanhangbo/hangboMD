# hangboMD

轻量本地 Markdown 编辑器，Tauri 2 + SolidJS + TypeScript。主平台 Windows，兼容 Linux / macOS。

- 文件格式：普通 `.md`，以及自定义 `.textpack`（无加密标准 zip 包，可直接解压）
- 不做主题切换，只有一套基础浅色界面
- 不针对十万字以上大文档做优化，定位是「快速打开、随手记、可打包带走」

## 下载

目前以源码构建为主，尚未发布预编译安装包。构建方式见下方「快速开始」，
产物为 `hangboMD_<版本>_x64-setup.exe`（Windows 10 / 11 x64，依赖 WebView2 Runtime，Win11 自带）。

待发布后，安装包会挂在 [Releases](https://github.com/tanhangbo/hangboMD/releases) 页面。

---

## 1. 快速开始

### 环境要求（Windows）

1. **Node.js 18+**（本仓库在 Node 22 上验证过前端构建）与 **pnpm**（依赖以 `pnpm-lock.yaml` 为准）
2. **Rust stable**（`rustup` 安装）
3. **C++ 链接器**，二选一：
   - **MSVC**：Visual Studio Build Tools，安装时勾选「使用 C++ 的桌面开发」
   - **GNU**（无需管理员权限）：[MinGW-w64](https://github.com/brechtsanders/winlibs_mingw)（UCRT 版）
     解压后把 `bin` 加入 `PATH`，再执行 `rustup default stable-x86_64-pc-windows-gnu`
4. **WebView2 Runtime**（Win11 自带；Win10 需装 Evergreen Runtime）

### 命令

```bash
pnpm install          # 安装前端依赖
pnpm tauri dev        # 开发运行（先起 vite:1420，再编译 Rust 并打开窗口）
pnpm tauri build      # 生成 exe 与安装包，产物在 src-tauri/target/release/
```

只验证前端（不启动 Tauri）：

```bash
pnpm run build        # tsc --noEmit + vite build
```

产物位置：

- 可执行文件：`src-tauri/target/release/hangbo-md.exe`（可直接运行）
- 安装包：`src-tauri/target/release/bundle/nsis/hangboMD_<版本>_x64-setup.exe`

> 图标：`src-tauri/icons/` 已包含 Windows 需要的 png + ico。若要给 macOS 打包，先用
> `pnpm tauri icon src-tauri/icons/source.png` 重新生成整套图标（会补 `.icns`）。

首次 `tauri dev` / `tauri build` 会编译全部 Rust 依赖（数分钟），之后增量很快。

### 踩坑提醒

- **版本必须对齐**：`@tauri-apps/api` 与 `tauri` crate、`@tauri-apps/plugin-*` 与 `tauri-plugin-*`
  crate 必须处于同一主次版本，否则 `tauri build` 会在开头直接拒绝构建。升级时两边一起动。
- **打包卡在下载 NSIS**：Tauri 会从 GitHub 拉取 NSIS 工具链，网络不稳时容易超时。
  可手动下载解压到 `%LOCALAPPDATA%\tauri\NSIS\nsis-3.13`，或设置环境变量 `NSIS_PATH`
  指向包含 `makensis.exe` 的目录（Tauri 2.13+ 支持）。
- **国内网络**：cargo 建议换镜像（rsproxy、清华源等），否则拉取 crates 极慢；GitHub 直连
  不稳定时可配合代理下载 NSIS / WiX。

---

## 2. 目录结构

```
hangboMD/
├── src/                        # 前端（SolidJS）
│   ├── App.tsx                 # 应用外壳：标签页、保存/自动保存、外部变更、拖拽、快捷键
│   ├── styles.css              # 全部界面样式（含菜单栏 / 工具栏）
│   ├── components/
│   │   ├── MenuBar.tsx         # 菜单栏（文件 / 编辑 / 插入 / 视图 / 帮助）
│   │   ├── Toolbar.tsx         # MarkdownPad 风格图标工具栏（格式/视图/查找/设置）
│   │   ├── Sidebar.tsx         # 双面板：文件夹树（懒加载）+ 文档大纲
│   │   ├── TabBar.tsx          # 标签栏（30 上限、dirty 圆点）
│   │   ├── SourceEditor.tsx    # CodeMirror 6 源码视图 + 文档内查找
│   │   ├── RichEditor.tsx      # 编辑模式：contenteditable 富文本，DOM ⇄ markdown 双向
│   │   ├── Preview.tsx         # 预览 / 只读视图，解析 tp-cache / tp-attach
│   │   ├── SettingsModal.tsx   # 源码/预览字体、字号、行高
│   │   ├── CachePanel.tsx      # 资源缓存面板（仅手动清理孤立资源）
│   │   └── Modal.tsx           # 通用确认弹窗
│   ├── editor/search.ts        # 搜索命中装饰（持续高亮）
│   ├── lib/
│   │   ├── ipc.ts              # Rust 命令的类型化封装
│   │   ├── markdown.ts         # markdown-it + DOMPurify（允许 tp- 协议）
│   │   ├── cache.ts            # 缓存资源 → blob URL
│   │   ├── textpack.ts         # 资源引用收集、打包清单、路径工具
│   │   ├── outline.ts          # 标题提取 + slug
│   │   └── bridge.ts           # 当前编辑器/预览的跳转、插入桥
│   └── stores/app.ts           # 类型、默认设置、设置持久化、标签上限
└── src-tauri/
    ├── src/
    │   ├── lib.rs              # 命令注册与入口
    │   ├── cache.rs            # 全局永久缓存、引用登记、孤立资源清理、附件导出
    │   ├── textpack.rs         # 解包/打包、manifest、完整性校验、原子覆盖
    │   ├── watcher.rs          # notify 文件监听 + 自身写入抑制
    │   └── util.rs             # 原子写、文件名净化、重名消解
    ├── capabilities/default.json
    ├── tauri.conf.json
    └── icons/
```

---

## 3. 关键设计

### 3.1 文档内部与磁盘的两种形态

| 场景 | 正文里的图片/附件写法 | 资源位置 |
| --- | --- | --- |
| 编辑中的 `.md` | `![alt](tp-cache://<uuid>.png)` / `[a.pdf](tp-attach://<uuid>/a.pdf)` | 全局缓存目录 |
| 编辑中的 `.textpack`（内存） | 同上 | 全局缓存目录 |
| `.textpack` 包内的 `main.md` | `![alt](assets/<文件名>)` | 包内 `assets/` |
| 普通 `.md` 存盘 | 仍是 `tp-cache://...` | 仍在全局缓存（不会导出 assets） |

也就是说：**打开** textpack 时，包内相对路径会被改写成 `tp-*` 协议；**保存** textpack 时，
正文里的 `tp-*` 会被换回包内相对路径。这样解压出来的包可以直接用任何 Markdown 工具打开。

### 3.2 textpack 格式

```
main.md            # 主文档（UTF-8）
manifest.json      # 简易清单
assets/xxx.png     # 图片/附件，按原始文件名存放，重名自动追加 -2
```

```json
{
  "version": 1,
  "main": "main.md",
  "resources": [
    { "path": "assets/cover.png", "name": "cover.png", "uuid": "…", "kind": "image" },
    { "path": "assets/需求.pdf", "name": "需求.pdf", "uuid": "…", "kind": "file" }
  ]
}
```

写入流程（`textpack.rs::pack`）：

1. 写到同目录 `xxx.tmp.textpack`
2. 重新打开临时包，校验条目数、逐条读完、大小比对
3. 通过后用 `fs::rename` 原子覆盖（Windows 上目标存在时先删除再改名）
4. 任一步失败：**保留 tmp 并弹窗告知路径**，绝不半覆盖原文件

### 3.3 资源缓存

- 位置：`app_data_dir/cache`（Windows 通常是 `%APPDATA%\com.hangbo.md\cache`）
- 命名：`uuid.ext`，图片不支持预览的格式（tiff/ico/avif/heic…）在插入阶段一次性转 png；SVG 原样保留
- `refs.json` 记录「文档 → 引用的资源」，由前端在内容变化后防抖上报
- 清理：只手动触发，删除「没有任何文档引用」且「修改时间超过 2 分钟」的文件（避免误删刚插入还没落盘的内容）

### 3.4 外部变更

`notify` 监听每个打开的文件；自己写盘前后有 3 秒抑制窗口。检测到变更只发事件，前端弹窗
「忽略 / 重载」，不会自动覆盖，也不会静默重载。

### 3.5 网络图片

粘贴/输入的 `![](https://…)` 或 `<img src="https://…">` 会在 500ms 防抖后异步拉取，
成功后把正文里的链接替换成 `tp-cache://uuid.ext`；失败则保留原始 http 链接，预览里显示失败占位块。

### 3.6 图片缩放

预览支持原始 HTML，所以缩放就是写 HTML 标签（这也是需求里的约定）：

```md
<img src="tp-cache://<uuid>.png" width="320">
```

`markdown.ts` 开了 `html: true`，并用 DOMPurify 过滤，允许 `src/width/height`。

### 3.7 编辑模式（富文本）

源码视图是「改 markdown」，编辑模式是「改排版」：同一份文档在 `contenteditable` 里以渲染结果呈现，
加粗、标题、列表、引用、链接、插图都直接在版面上操作，切换回源码视图时再序列化成 markdown。

- 渲染：`renderMarkdown` 的同一套 HTML，字号行高跟随「预览字体」设置
- 回写：`lib/rich.ts` 用 turndown + GFM 插件，标题/列表/表格/代码块/链接都能还原成 markdown；
  带 `width`/`height` 的图片按需求写成 `<img src=… width=…>`，中文附件路径不做百分号转义
- 只在真正发生编辑时回写（脏标记），只是切换视图不会重排你的空行
- 工具栏格式按钮自动分流：源码视图走 CodeMirror 的命令，编辑模式走 `document.execCommand`
  （加粗、斜体、标题、列表、引用、缩进、链接、表格、分隔线、撤销重做）
- 拖拽/粘贴插图、插入附件在编辑模式下同样插入到光标处
- 已知取舍：表格对齐行会被规整成 `| --- |`（左对齐语义不变）；极复杂的嵌套 HTML 可能被压平

---

## 4. 需求对照

| 需求 | 实现位置 |
| --- | --- |
| 启动快、标签 30 上限并弹窗 | `stores/app.ts` `MAX_TABS`、`App.tsx::guardTabLimit` |
| 打开文件自动切换目录树 | `App.tsx::openPath` → `setState("rootDir", dirName(path))` |
| 文件外部变更弹「重载/忽略」 | `watcher.rs`、`App.tsx` 的 `doc-extern-changed` 监听 |
| 源码 / 编辑（富文本）/ 预览 / 只读四视图，无分屏 | `App.tsx::setView`、`RichEditor.tsx`、`Preview.tsx` + `readonly` |
| 侧边栏目录树 + 大纲 | `Sidebar.tsx` |
| 文档内循环查找 + 持续高亮 | `SourceEditor.tsx`（SearchCursor）+ `editor/search.ts` 装饰 |
| 源码/预览字体字号行高独立 + 持久化 | `SettingsModal`、`stores/app.ts::loadSettings` |
| 拖拽/粘贴插图、HTML 缩放写法 | `App.tsx` 拖拽事件、`SourceEditor` 粘贴、`markdown.ts` |
| 自动保存 3s / 10s 防抖 | `App.tsx::autoSaveTick` |
| 全局永久缓存 + 手动清理孤立资源 | `cache.rs`、`CachePanel.tsx` |
| tp-cache 协议与 hover 提示 | `SourceEditor` 的 `protocolTooltip`、`Preview` 的 `title` |
| 网络图片异步拉取/失败保留原链接 | `App.tsx::pullRemoteImages`、`lib.rs::fetch_remote_image` |
| SVG 保留、其他格式转 png | `lib.rs::import_image` / `store_image_base64` |
| textpack 打包 + tmp + 校验 + 原子覆盖 | `textpack.rs` |
| 附件语法与只渲染下载链接 | `Preview.tsx::decorateLinks` + `cache_export` |
| 拖 md/textpack 开标签，拖图片/附件插入 | `App.tsx::handleDroppedPaths` |
| 菜单栏（Ctrl+N/O/S/Shift+S/W/F） | `MenuBar.tsx` + `App.tsx::runAction` |
| 图标工具栏（加粗/斜体/代码/引用/H1H2/列表/缩进/链接/图片/表格/分隔线） | `Toolbar.tsx` + `EditorBridge` 的 `wrapSelection`/`linePrefix`/`insertBlock` |

---

## 5. 已知取舍

- **不做大文档优化**：CodeMirror 全量 `doc.toString()` 比较用于外部同步，十万字以内无感。
- **图片走 blob URL**：预览时通过 IPC 读缓存再转 `blob:`，避免自定义协议在 Windows 上的路径差异；
  图片很多（几十张）时首次渲染会有轻微延迟。
- **textpack 内相对路径改写是字符串替换**：如果同一文件名在正文里以 URL 编码（`%20`）形式出现，
  不会被识别；正常编辑流程不会产生这种写法。
- **CSP 暂为 null**：开发期避免 HMR 被拦。若要发布，建议改成
  `default-src 'self'; img-src 'self' blob: data: https: http:; style-src 'self' 'unsafe-inline'`。

---

## 6. 界面结构

标题栏与窗口按钮由系统绘制（Windows 11 下是圆角窗口 + 白色标题栏 + − □ ×），应用内不重复绘制。
应用内部按原生 Windows 应用的层次：**菜单栏 22px**（文件 / 编辑 / 插入 / 视图 / 帮助，Alt+F/E/I/V/H 直接打开）
→ **工具栏 30px 横跨整窗**（22×22 图标按钮，15px 图标）→ **[侧栏 248px | 标签条 26px + 编辑区]**
→ **状态栏 22px 横跨整窗**，右侧按单元格分段。

度量全部按 Win32 口径：UI 字 12px（9pt），按钮 23px 高，输入框 21px，滚动条 15px 方形凹槽；
配色只有系统灰 `#f0f0f0` 与系统蓝 `#0078d7`（hover `#e5f1fb`，选中 `#cce4f7`），零圆角、零渐变卡片。

> 浏览器预览壳（`demo/`）额外画了一条模拟的 Windows 11 标题栏与窗口阴影，只是为了让截图看到整窗效果；
> 真机 `npm run tauri dev` 时这条标题栏由操作系统提供，应用本身不画。

工具按钮全部走同一条 `runAction(id)` 分发：`file.new`、`fmt.bold`、`fmt.h1`…，菜单项与快捷键复用同一份逻辑。

---

## 7. 下一步可以做的（未在本次范围内）

- 主题切换（当前刻意只有一套样式）
- 分屏预览
- 图片在预览里直接拖拽改尺寸并回写 HTML 宽度
- textpack 加密 / 签名

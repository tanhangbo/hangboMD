# hangboMD

轻量本地 Markdown 编辑器，Tauri 2 + SolidJS + TypeScript。主平台 Windows，兼容 Linux / macOS。

- 文件格式：普通 `.md`，以及自定义 `.textpack`（无加密标准 zip 包，可直接解压）
- 不做主题切换，只有一套基础浅色界面
- 不针对十万字以上大文档做优化，定位是「快速打开、随手记、可打包带走」

---

## 1. 快速开始

### 环境要求（Windows）

1. **Node.js 18+**（本仓库在 Node 22 上验证过前端构建）
2. **Rust**（stable，`rustup` 安装）
3. **Visual Studio Build Tools**（勾选「使用 C++ 的桌面开发」，提供 MSVC 链接器）
4. **WebView2 Runtime**（Win11 自带；Win10 需要装 Evergreen Runtime）

### 命令

```bash
npm install          # 安装前端依赖
npm run tauri dev    # 开发运行（会先起 vite:1420，再编译 Rust 并打开窗口）
npm run tauri build  # 生成安装包 / exe，产物在 src-tauri/target/release/bundle
```

只验证前端（不启动 Tauri）：

```bash
npm run build        # tsc --noEmit + vite build
```

中文 MSI 安装包（WiX 模板默认 `Codepage=1252`，正文含中文时 `light.exe` 会报 `LGHT0311`）：

```bash
npm run tauri build -- --bundles msi --config src-tauri/tauri.wix-zh.json
```

> `src-tauri/wix/main.wxs` 是 Tauri 官方模板的副本，只把 `Product/@Codepage` 改成 `936`；
> `src-tauri/tauri.wix-zh.json` 是引用它并把 installer 语言设为 `zh-CN` 的构建配置。

> 图标：`src-tauri/icons/` 已包含 Windows 需要的 png + ico。若要给 macOS 打包，先用
> `npm run tauri icon src-tauri/icons/source.png` 重新生成整套图标（会补 `.icns`）。

首次 `tauri dev` 会编译 Rust 依赖（几分钟），之后增量很快。

---

## 2. 目录结构

```
hangboMD/
├── src/                        # 前端（SolidJS）
│   ├── App.tsx                 # 应用外壳：标签页、保存/自动保存、外部变更、拖拽、快捷键
│   ├── styles.css              # 全部界面样式（含菜单栏 / 工具栏）
│   ├── components/
│   │   ├── MenuBar.tsx         # 菜单栏（文件 / 编辑 / 插入 / 视图 / 帮助）
│   │   ├── StyleBar.tsx        # 编辑区上方的样式工具栏（段落样式 / 行内 / 列表 / 插入）
│   │   ├── Toolbar.tsx         # 图标集与按钮原子（StyleBar 复用其中的 icons）
│   │   ├── Sidebar.tsx         # 双面板：文件夹树（懒加载）+ 文档大纲
│   │   ├── TabBar.tsx          # 标签栏（30 上限、dirty 圆点）
│   │   ├── SourceEditor.tsx    # CodeMirror 6 源码视图 + 文档内查找
│   │   ├── RichEditor.tsx      # 编辑模式：contenteditable 富文本，DOM ⇄ markdown 双向
│   │   ├── Preview.tsx         # 预览（双栏右屏用），解析 tp-cache / tp-attach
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

### 版本

| 版本 | 内容 |
| --- | --- |
| 2.4.0 | 样式工具栏 + 两处启动/窗口修正：① 编辑区上方新增常驻样式工具栏（参考 Obsidian 的格式工具条）：段落样式下拉（正文 / 标题 1–6）、加粗 / 斜体 / 删除线 / 行内代码、引用 / 无序 / 有序 / 任务清单 / 缩进、链接 / 图片 / 表格 / 代码块 / 分隔线、撤销 / 重做、查找，按钮按光标处的实际样式高亮（编辑模式读 ProseMirror 状态，源码 / 双栏读 CodeMirror 行首标记与选区两侧符号），窄窗口下横向滚动不换行；② 双击文档冷启动时不再先闪一下「打开文件 / 新建文档」空态：读启动参数期间只铺一块同色底，文件读完才亮相，没有文件才显示空态；③ macOS 双击标题栏要连点两次才最大化：`data-tauri-drag-region` 上的原生拖拽会吃掉第二次点击，改为自己按按下时间判双击（与 dblclick 共用 400ms 去重），并把 macOS 的最大化改成按显示器可用区域直接算尺寸（无边框窗口上原生 `toggleMaximize` 第一次常常不生效），顶边让出 25pt 菜单栏，还原时回到原来的外框 |
| 2.3.0 | 图片路径里的空格不再破坏 Markdown：① 渲染前统一转义（`![](assets/驱动 - ZMQ.png)` → `![](assets/驱动%20-%20ZMQ.png)`），只动渲染不动磁盘原文；② 抽图正则先转义再抽，否则会在空格处截断成 `assets/驱动` 导致这张图永远不被请求；③ Milkdown 喂料前同样转义（ProseMirror 解析器也会在空格截断，之前会显示成一行纯文本），用户一旦编辑回吐的 markdown 自然升级为 %20 形式；④ 打包 textpack 时 `assets/文件名` 写进正文用 %20 转义，包内条目名与 manifest 仍保留原始名，解包时按编码形式再匹配一次；⑤ `encodeMdPath()` 统一只转义空格/圆括号/尖括号/井号/问号，中文保留、`%` 绝不二次编码 |
| 2.2.0 | 字体与缩放：① 设置面板的输入框改成本地草稿驱动（原来 value 直接绑 store，每敲一键 store 回写一次就把光标打回去，macOS 中文输入法下尤其明显，表现为「字体根本改不了」），并给预览/源码字体各加一排快速选择 chips（系统默认 / 苹方 / 宋体 / 思源黑体 / Inter / 楷体，源码侧 等宽默认 / JetBrains Mono / SF Mono）；② 新增字号快捷键 `Ctrl + =` 放大、`Ctrl + -` 缩小、`Ctrl + 0` 复位（step 2px，范围 10–48px；源码视图调 `srcSize`，富文本/双栏调 `prevSize`），keydown 走 capture 阶段并在编辑区里也生效，缩放后状态栏旁弹一行当前字号 |
| 2.1.0 | macOS 侧六项修复：① 预览/编辑字体、字号、行高改动现在实时生效（Milkdown 原来只在建编辑器那一刻设一次 inline style），设置项改为合并后落盘，一次性迁移的结果会写回 localStorage 且只把 Noto 插回"仍是默认 Inter 栈"的配置，用户自定义字体栈不再被悄悄重置；② 补上 `RunEvent::Opened`（macOS Finder 双击/右键打开文档走这条系统事件，之前只处理命令行参数，故双击没反应），既 emit `open-files` 又塞进 `LaunchFiles` 供冷启动取走；③ 侧栏子文件夹读取失败不再静默成空目录：每个目录独立错误态，"没有访问权限 · 点此重试"或"读取失败 · 点此重试：…"，真正空目录标"空文件夹"；④ 新增 `icons/icon.icns`（从 1024 源图按 icp4…ic10 十一档生成）并并入 `bundle.icon`；⑤ `package-lock.json` 与实际 `package.json` 对齐，`tauri.conf.json` 里残留的 `version: 0.5.0` 改为与 Cargo 一致；⑥ 拖入 `.markdown` 不再当附件插入，打开/另存对话框与侧栏识别一并支持 `.markdown` |
| 2.0.0 | 图片加载不再卡主线程：`load_local_images` 改为每批 4 张请求（原来一次把所有图 base64 串回传，十几张大图光反序列化就顶住 UI），单张 base64 超 1.5MB 时先让出一帧再 `atob`，`cacheUrl` 加 3 并发闸门并把旧 blob URL 及时 revoke；每批解码完就通知视图，图是分批"长出来"而不是一次性重建整篇 |
| 1.9.0 | 修两个交互缺陷：① 标签总列表原来 `right:0` 挂在 `＋` 容器上，按钮靠左时面板左缘溢出窗口，改为点开时按按钮实际位置算 `left/top` 并夹在窗口内；② Windows 下连点侧栏文件后光标变拖拽形、点击整体失效，补三道防线——全局 `dragstart` 捕获阻止 DOM 原生拖拽、`-webkit-user-drag: none`、`openPath` 增加同路径重入保护；③ 富文本占位图加 `tpBlank` 标记，杜绝 `attributeFilter:["src"]` 的 MutationObserver 被自己反复赋 src 触发，observer 回调再加 60ms 合并 |
| 1.8.0 | 标题栏瘦身：只留「文件列表 / 主菜单 / 标签 + 新建 + 全部标签」，撤销重做、加粗斜体标题列表、源码/双栏/编辑切换、查找、主题、字体设置、资源缓存、关于全部收进主菜单（视图组新增侧栏切换与四套主题勾选）；标签右侧固定一段 64px 拖拽留白，标签开到 30 个上限也不会失去拖动窗口的位置，双击该区域最大化 |
| 1.7.0 | 修本地图片「首次打开不显示、切标签回来才出现」的竞态：`load_local_images` 还在 IPC 往返时预览/富文本已经渲染完，之前没有人再触发贴图。新增 `onLocalImagesChanged` 订阅，解析完成后主动重绘；未解析期间用 1×1 透明像素占位（不再画成破图）。macOS 下图片读取失败若命中 TCC 权限，错误带 `PERMISSION_DENIED` 前缀并给出可操作文案（重新选择文件夹 / 系统设置授权），`metadata` 失败也不再一律当成"文件不存在" |
| 1.6.0 | 标签管理入口补全：标题栏新增「全部标签」按钮，下拉面板列出全部 30 个标签（类型徽标、未保存圆点、逐个关闭、点击切换，头部显示 N/30）；标签右键菜单支持「切换到此标签 / 关闭 / 关闭其他 / 关闭全部」，批量关闭时未保存修改合并为一次汇总确认，不再连环弹窗 |
| 1.5.0 | 标签溢出治理：切换/新建/关闭标签时自动把当前标签滚进视野并吸附到标签起点，溢出侧加渐隐遮罩不露半截字；标签条支持鼠标滚轮横向滑动；`＋` 移出滚动区始终可见；工具区与视图分段按钮改为不收缩，标签再多也不会把「源码/双栏/编辑」压成两行 |
| 1.4.0 | 切换标签时左侧文件树跟随该文档所在目录并重扫（同目录也重扫，别处新增的 md 立刻可见）；macOS 无权限读目录时不再静默给空树：后端把 EPERM/EACCES 标为 `PERMISSION_DENIED`，前端弹「重新选择文件夹 / 打开系统设置」引导，选择文件夹后先真读一次再落地 |
| 1.3.0 | 折叠侧栏后阅读列自动收窄居中（约 790px 行宽），宽屏不再出现整屏长行；源码与双栏折叠后补上左右内边距；Cargo `crate-type` 改为仅 `rlib`（去掉 cdylib/staticlib），解决 Windows MinGW 下 release 链接报 `export ordinal too large` |
| 1.2.0 | 融合式外壳：标题栏、侧栏、状态栏与纸面同色，只留 1px 发丝线，标签改成浮在同色底上的淡底块，去掉编辑区原来的 inset 灰线 |
| 1.1.0 | 框架层主题：标题栏调色盘面板可选浅灰 / 暖橙 / 森林绿 / 酷黑四套配色，只换窗口框架与界面控件，编辑区正文跟随深浅；酷黑下源码高亮、编辑区正文、行内代码与表格同步转深 |
| 1.0.0 | 随包分发思源黑体：Noto Sans SC 可变字体（wght 100–900，7.5MB woff2，OFL）作为汉字兜底，字体栈 Inter → 苹方 → 思源 → 雅黑；UI 字体同步换上，老配置做了一次性迁移（只换字体不动字号行高） |
| 0.9.0 | 排版向 macOS 靠：随包分发 Inter 可变字体（OFL，352KB）+ 系统字体栈 PingFang/HarmonyOS/MiSans 优先，正文 17px / 1.72 行高 / `#1d1d1f` 深灰、标题 -0.022em 字距、字重 590、开启 antialiased 与 optimizeLegibility；源码 14px / 1.65；老配置里的 Segoe UI 16px 做了一次性迁移 |
| 0.8.0 | 纸张视图默认「铺满」：编辑模式启动即满幅白底（对齐 Markra 观感），需要页边时仍可从「视图」切窄/标准/宽；老配置里的标准 820 做了一次性迁移 |
| 0.7.0 | 继续对齐 Markra：标签列表直接并进 46px 标题栏（横向滚动、active 白底、✕ hover 才明显），独立的第二条标签条取消；侧栏头部改成「文件 / 大纲」两个文字 tab（可来回切、大纲带条数），下方新增「最近打开的目录」折叠块 + 底部齿轮设置；打开文件自动弹出左侧文件面板 |
| 0.6.0 | 界面按 Markra 式重排：菜单栏 / 工具栏 / 标签条收成一条 46px 统一标题栏——左侧侧栏开关与主菜单（☰ 弹出分组菜单面板）、中间居中文档名片（点开即标签切换列表）、右侧撤销重做 / 格式工具弹层 / 源码·双栏·编辑分段控件 / 查找 / 更多 / 窗口按钮；标签条只在 ≥2 个标签时出现；窗口改为无系统装饰（decorations=false + shadow），自绘拖拽区与最小化/最大化/关闭；版本号移到状态栏右侧与菜单面板底部 |
| 0.5.0 | 窗口框架换成 macOS 风格：菜单栏 30px 轻量文字 + 蓝底圆角选中、工具栏 46px / 28×28 圆角按钮、另画一套 SF 线条图标（单色描边、随主题变灰/变蓝）、视图切换做成 macOS 分段控件、标签条 34px 圆角标签、侧栏与状态栏浅灰细边框、菜单弹层圆角 + 毛玻璃 + 大阴影、滚动条叠加式细条（编辑区样式不变） |
| 0.4.0 | Obsidian 式活动栏（文件/大纲二选一、默认折叠）、标题栏与关于框显示版本号（版本只在 package.json / Cargo.toml 维护） |
| 0.3.0 | 文件关联（.md/.markdown/.textpack）、启动参数打开文件、单实例转发、本地图片解析、纸张只在编辑模式且宽度可调 |

## 3. 关键设计

### 3.1 文档内部与磁盘的两种形态

| 场景 | 正文里的图片/附件写法 | 资源位置 |
| --- | --- | --- |
| 编辑中的 `.md` | `![alt](tp-cache://<uuid>.png)` / `[a.pdf](tp-attach://<uuid>/a.pdf)` | 全局缓存目录 |
| 编辑中的 `.textpack`（内存） | 同上 | 全局缓存目录 |
| `.textpack` 包内的 `text.md` | `![alt](assets/<文件名>)` | 包内 `assets/` |
| 普通 `.md` 存盘 | 仍是 `tp-cache://...` | 仍在全局缓存（不会导出 assets） |

也就是说：**打开** textpack 时，包内相对路径会被改写成 `tp-*` 协议；**保存** textpack 时，
正文里的 `tp-*` 会被换回包内相对路径。这样解压出来的包可以直接用任何 Markdown 工具打开。

### 3.2 textpack 格式

```
text.md            # 主文档（UTF-8，TextPack 规范名）
manifest.json      # 简易清单
info.json   # TextPack 规范要求的根级元数据（小写，MarkText 等按此校验）
assets/xxx.png     # 图片/附件，按原始文件名存放，重名自动追加 -2
```

```json
{
  "version": 1,
  "main": "text.md",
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

### 3.5 网络图片 / 剪贴板里的图片

所有图片一律先落进全局缓存，再以 `tp-cache://` 写进正文，正文里不留外链：

- **打开文档就落盘**：`openPath` 之后立刻扫一遍正文，把 `![](https://…)` / `<img src="https://…">` 逐张下载进缓存，
  再改写成 `tp-cache://uuid.ext`；不依赖你先编辑一下才触发
- 输入/粘贴的新外链：内容变化后 500ms 防抖走同一条下载通道
- 下载失败：保留原始 http 链接，预览里给一张「外链图片未落到本地 + 重试下载」的占位卡；
  编辑模式里失败图片会被标成虚线占位（`img.img-broken-remote`），点一下也重新下载
- 失败记录按「标签 id + url」记，重试会清掉失败标记重新拉，不会一次失败就永久放弃
- 保存 TextPack 前会再扫一遍：还有没下载成功的外链图片就明确提示「离线打开会显示不出来」，可选择仍然保存或取消
- 剪贴板直接是图片（截图、浏览器右键复制图片）：`paste` 事件里按文件读成 base64 落盘（窗口级 capture 监听，源码视图和编辑模式都覆盖）
- 从网页复制的图片（只有 HTML、没有文字）：取出 `<img src="data:… / https:…">`，data 直接解码入缓存，https 走同一下载通道
- 往编辑模式粘贴 `![](…)` 的 markdown 片段：按图片插入，而不是被当成纯文本转义成 `!\[\]\(…\)`

### 3.6 图片交互

- **单击图片**：弹出小黄条显示它的真实位置（缓存文件名 + `cache_path` 返回的绝对路径），4 秒后自动消失
- **拖右下角**：光标变成 `nwse-resize`，实时改宽度；松手后写回正文。原本是 `![]()` 的会升级成
  `<img src="…" alt="…" width="N">`，本来就是 `<img>` 的只改 / 补 `width`。编辑模式和双栏预览都能拖
- 预览仍然按原始 HTML 渲染（`html: true` + DOMPurify 放行 `src/width/height`）

### 3.7 保存与资源打包（TextPack 规范兼容）

- 文档里出现 `tp-cache://` / `tp-attach://` 时，保存会先问一句「保存为 TextPack」：
  TextPack 才能把图片附件一起带走，只存 `.md` 就只有文本；取消则不写盘
- 新建文档的默认保存名也会跟着变成 `未命名.textpack`
- 选择存 TextPack 后，目标路径自动把 `.md` 换成 `.textpack`，标签的 `kind` 同步切换，后续自动保存沿用 TextPack 规则
- 打包时后端会再扫一遍正文：前端清单漏传、或富文本把协议写成 `tp-cache\://` 的，都会自动补进 `assets/`，
  保证 zip 里 `assets/` 不会出现「有目录没文件」的情况；打包完会回报资源个数与总字节数
- 校验：打包后若正文里仍残留 `tp-cache://` / `tp-attach://`，直接判失败、不覆盖原文件
- 包结构按 TextBundle/TextPack 规范写：根目录 `info.json`（小写）+ `text.md` + `assets/`，MarkText、Bear、Ulysses 这类按规范校验的工具可以直接打开；额外多一个 `manifest.json` 存 uuid 映射，规范工具会忽略
- 反向兼容：打开别家生成的 `.textpack`（`info.json` + `text.md` + `assets/`）时，会自动跳过 `info.json`，不把它当资源塞进缓存

### 3.7b 纸张视图（只有编辑模式）

**源码模式与双栏模式不铺纸**：整块编辑区平铺、无灰底、无阴影，尽量多地显示代码。
纸张只出现在「预览编辑模式」，模仿 Word 的页面感。

- 工作台底色 `#e4e6e9`，正文区是一张居中的白纸，1px 浅描边 + 三层阴影
  （`0 0 0 1px / 0 2px 5px / 0 10px 28px`），页边距 46/56px
- 纸宽可调，三种方式都行：
  1. 拖纸的左/右边缘（鼠标到边缘变 `col-resize`，1px 移动 = 宽度 2px，因为纸居中）
  2. 双击边缘恢复标准 820px
  3. 视图菜单直接选「窄 680 / 标准 820 / 宽 1040 / 铺满」
- 宽度记在 `Settings.paperWidth`，随设置持久化；`0` 表示铺满（去掉边框阴影，回到平铺）
- 视图菜单勾选项「编辑模式 Word 纸张（页边 + 阴影）」可整体关掉，回到全宽平铺
- 排版设置（字体、字号、行高）不受影响

### 3.11 侧栏（Obsidian 式活动栏）

左侧是一条 38px 宽的活动栏，两个图标：**文件列表**、**大纲**。

- 点图标 → 展开对应面板；**再点同一个图标 → 折叠**（和 Obsidian 的 ribbon 一样）
- 同一时间只显示一个面板：文件树和大纲不再上下挤在一起
- **默认折叠**：启动进来就是折叠态，编辑器占满整宽；不做持久化，避免"上次开着这次还开着"的意外
- 面板头部右上角还有一个向左的箭头按钮，用来快速折叠
- 展开/折叠后会 `dispatchEvent(resize)`，让 CodeMirror / Milkdown 重新量宽度（实测源码视图 1096 → 848 → 1096）

### 3.10 文件关联与双击打开（Windows）

**安装包会注册的扩展名**：`.md` / `.markdown` / `.textpack`（`tauri.conf.json` 的 `bundle.fileAssociations`）。
装完 0.3.0 的安装包后，右键 `.md` →「打开方式」里就会出现 hangboMD。

注意两点：

- 只有**安装包**（`npm run tauri build` 出来的 NSIS `.exe` / MSI）才会写注册表；直接跑
  `src-tauri/target/release/hangboMD.exe` 的便携版不会注册。便携版想关联，就导入
  `tools/注册文件关联.reg`（先用记事本把里面的 exe 路径改成自己的）。
- Windows 10/11 不再允许安装程序静默抢占默认程序，所以装完只是**出现在「打开方式」列表**里，
  要设成默认得手动点一次「始终使用此应用」。

**双击文件不再落在空白主页**：

- 启动时 Rust 读 `argv`，用 `collect_openable` 只挑存在的 `.md/.markdown/.textpack`，存进
  `LaunchFiles`；前端挂载后调 `take_launch_files` 取走并逐个 `openPath`。
- 同时装了 `tauri-plugin-single-instance`：已有窗口时再双击，第二个进程不会新开一个空白实例，
  而是把路径 `emit("open-files")` 给现有窗口，并 `unminimize + setFocus`。
- 前端监听 `open-files` 事件，收到就打开；同一文件已打开时走的是切标签而不是重复开。

### 3.9 本地图片

文档里引用本机图片的三种写法都会在打开时解析：

- 相对路径：`![图](images/a.png)`、`![](./a.png)`、`![](../assets/a.png)` —— 按**当前文档所在目录**解析
- 绝对路径：`![](C:\Users\tanha\Desktop\笔记\1.png)`（`\` 或 `/` 都认，中文目录也认）
- 文件 URL：`![](file:///C:/Users/tanha/1.png)`

解析在 Rust 侧完成（`load_local_images`）：统一分隔符 → 拼文档目录 → 读文件（上限 64MB）→ 返回 base64，
前端转成 blob URL 交给预览和 Milkdown 显示。**原始 markdown 不改写**，`C:\…\1.png` 一直是原文。

注意 markdown-it 会把反斜杠编码成 `%5C`、中文编码成 `%E7%AC%94`，前端比较路径前会整串 `decodeURIComponent`，
所以百分号态和原文态能对上。

找不到文件时：预览里出现「本地图片读取失败 + 绝对路径 + 原因」提示卡；编辑模式下图片是虚线块，悬停/点击能看到完整路径。

保存 TextPack 时，这些本地图片会先收进全局缓存再打进 `assets/`，拷到别的机器也能看。

### 3.8 编辑模式（WYSIWYG）

源码视图是「改 markdown」，编辑模式是「改排版」：同一份文档直接渲染成成品样式，
加粗、标题、列表、引用、链接、表格、插图都在版面上操作，切回源码视图时再序列化成 markdown。

- 引擎：Milkdown 7（ProseMirror），`@milkdown/kit` 的 commonmark + gfm + listener + history + clipboard + cursor + indent
- 样式：编辑器根节点沿用预览的 `preview-body` 类，字号/行高/字体跟随「预览字体」设置，视觉与预览一致
- 回写：`listenerCtx.markdownUpdated` 260ms 防抖 → `normalizeMarkdown()` → 交给外层写回
- 规整（`lib/markdownFormat.ts`）：无序列表统一 `-`、表格去掉对齐补白并把对齐行收敛成 `| :-- | --- | --: |`、
  分隔线统一 `---`、代码块内的内容不动 —— 目的是「编辑一处，diff 只有一处」
- 新建 / 打开文档默认进入编辑模式（预览即版面），需要看源码点时切回源码
- 双栏模式两栏按滚动比例互相跟随（150ms 内在跟随的一方优先）
- 只在真正发生编辑时回写，切视图不会重排你的空行与换行
- 工具栏格式按钮分流：源码视图走 CodeMirror 命令，编辑模式走 ProseMirror 命令
  （加粗、斜体、行内代码、H1/H2、有序/无序列表、引用、缩进、链接、表格、分隔线、撤销重做、全选）
- 图片：普通 `![](tp-cache://…)` 走 image 节点；带 `width` 的 `<img …>` 由自定义 node view 原样渲染，
  底部 `src` 异步换成 blob 供显示，节点属性里仍保留 `tp-cache://`，回写不会被改坏
- 选区为空时点 B/I/代码，会给「接下来输入的字」加格式（ProseMirror stored marks 的行为）
- 已知取舍：编辑器重排时会把列表 marker、表格列宽对齐这类纯排版细节规范化；
  归内查找（Ctrl+F）目前只在源码视图提供

---

## 4. 需求对照

| 需求 | 实现位置 |
| --- | --- |
| 启动快、标签 30 上限并弹窗 | `stores/app.ts` `MAX_TABS`、`App.tsx::guardTabLimit` |
| 打开文件自动切换目录树 | `App.tsx::openPath` → `setState("rootDir", dirName(path))` |
| 文件外部变更弹「重载/忽略」 | `watcher.rs`、`App.tsx` 的 `doc-extern-changed` 监听 |
| 三种模式：源码 / 源码+预览双栏 / 预览编辑（WYSIWYG） | `App.tsx::setView`、`RichEditor.tsx`、`Preview.tsx` |
| 纸张视图（白纸 + 左右页边 + 阴影，可关） | `styles.css` 的 `.paper …` 段、`MenuBar` 勾选项、`Settings.paper` |
| 侧边栏目录树 + 大纲 | `Sidebar.tsx` |
| 文档内循环查找 + 持续高亮 | `SourceEditor.tsx`（SearchCursor）+ `editor/search.ts` 装饰 |
| 源码/预览字体字号行高独立 + 持久化 | `SettingsModal`、`stores/app.ts::loadSettings` |
| 拖拽/粘贴插图、HTML 缩放写法 | `App.tsx` 拖拽事件、`SourceEditor` 粘贴、`markdown.ts` |
| 自动保存 3s / 10s 防抖 | `App.tsx::autoSaveTick` |
| 全局永久缓存 + 手动清理孤立资源 | `cache.rs`、`CachePanel.tsx` |
| tp-cache 协议与 hover 提示 | `SourceEditor` 的 `protocolTooltip`、`Preview` 的 `title` |
| 外链图片打开即落盘 / 失败可重试 | `App.tsx::pullRemoteImages` / `retryRemoteImage`、`lib.rs::fetch_remote_image`、`components/Preview.tsx`、`lib/imageTools.ts` |
| SVG 保留、其他格式转 png | `lib.rs::import_image` / `store_image_base64` |
| textpack 打包 + tmp + 校验 + 原子覆盖 | `textpack.rs` |
| 附件语法与只渲染下载链接 | `Preview.tsx::decorateLinks` + `cache_export` |
| 拖 md/textpack 开标签，拖图片/附件插入 | `App.tsx::handleDroppedPaths` |
| 菜单栏（Ctrl+N/O/S/Shift+S/W/F） | `MenuBar.tsx` + `App.tsx::runAction` |
| 样式工具栏（段落样式 H1–H6/正文、加粗/斜体/删除线/行内代码、引用/无序/有序/任务清单/缩进、链接/图片/表格/代码块/分隔线、撤销重做/查找，按光标处样式高亮） | `StyleBar.tsx` + `lib/formatState.ts`；源码侧 `EditorBridge` 的 `toggleWrap`/`linePrefix`/`clearBlock`/`taskList`/`codeBlock`，编辑模式侧 `RichEditor` 的 `formatState` |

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

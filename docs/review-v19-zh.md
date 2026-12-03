# 下一个大版本评估，及底层组件能力评估（2026-12-03）

评估对象：v18.3.0（`36efcac`）。

调查方法：
- 直接查看 `node_modules/@native-sdk/cli` 0.11.1 的源码，并下载 0.20.0-next.5 预发布包逐项对照；
- 用 npm registry 核对各依赖的最新版本；
- 查阅 KataGo、Zig、WebKit、Preact、TypeScript、Playwright 的发布说明，来源列在 §8。

标注“未核实”的条目，要先测量或验证，才能写进计划。

---

## 0. 结论

1. **下一个“大版本”现在没有理由叫 v19。**
   - 按 `CONTRIBUTING.md`，主版本号只留给数据格式或兼容性的破坏（存档、设置、备份、页面与外壳之间的桥）。
   - 下面推荐的事都不破坏兼容，应当是 **v18.4（次版本）**。
   - v19 留给第一个真正的破坏。最可能是提高最低 macOS 版本（见 §3.2、§3.3），这件事现在不该做。
2. **底层组件没有可以“升级就得到”的大能力，最大的变化反而是风险。**
   - **原生 SDK：** 已经转向一个不用 WebView 的新产品（0.20，实验性）。本应用无法迁移过去，KataGo 子进程一项就挡住了。0.11 这条线很可能不会再有大的更新。
   - **Zig：** 0.17 很可能不再支持 macOS 13（未核实）。
   - **结论：** 锁定 SDK 0.11.1 和 Zig 0.16，不追新版。
3. **真正值得用的新能力集中在两处：**
   - **KataGo 的新一代网络：** 可选的“强”网络从 2024 年的 b18 换成新的 transformer 网络，复盘明显更强。需要先在 Eigen 和 Metal 上测速。
   - **WebView 已经普遍具备的平台特性：** Popover、`@starting-style`、View Transitions，都可以带回退地使用。
   - **另外三项小的：** 0.11 自带的“最近打开的文件”，Preact signals，以及 Playwright 新增的无障碍视觉测试。
4. **最大的问题仍然不是技术问题。**
   - v18.1/18.2/18.3 的下载分别是 26、14、9 次，仓库没有任何外部 Issue（28 个编号全是自己的 PR）。
   - 再做一个大版本之前，最有价值的仍然是三件事：真人试用（H4）、更新签名（O1，约 10 分钟）、一个反馈入口。

---

## 1. 现状

| 项目 | 状态 |
| --- | --- |
| 版本 | v18.3.0（2026-12-02）；约 3 周内（11-11 至 12-02）从 v14 到 v18.3 |
| 下载 | v18.3.0：9；v18.2.0：14；v18.1.0：26 |
| 反馈 | 0 个外部 Issue、0 个外部 PR、0 星 |
| 门禁 | 659 个单元测试、158 项界面检查、91 个 Zig 测试、release-check，三平台打包自检全部通过 |
| 签名 | 应用未做代码签名（没有 Developer ID）；更新未签名（没有配置 `UPDATE_PUBKEY`） |
| 依赖 | npm 依赖都是最新或只差补丁版（eslint 10.16、playwright 1.65.2、globals 17.15） |

---

## 2. 下一个版本该做什么

### 2.1 定位建议：v18.4“更强的复盘，更少的自制代码”

**不加页面**，做三类事：

1. **复盘的质量：**
   - 可选的“强”网络换成当前一代；
   - 用 KataGo 1.17 起的分析选项，把“换你来下”做得更准（§3.4）。
2. **用平台已有的能力替换自制代码，并且只在回退方案简单时才替换：**
   - Popover、`@starting-style`；
   - Preact signals 承接分析的实时数据；
   - 系统的“最近打开的文件”。
3. **测试：**
   - Playwright 的 `reducedMotion`、`forcedColors`、`contrast` 视觉基线，覆盖“减少动态效果”和高对比度；
   - 用 WebP 基线减小仓库体积。

### 2.2 发布门槛（不变，且应当先做）

| # | 事项 | 谁 |
| --- | --- | --- |
| O1 | 生成 Ed25519 密钥，配置 `UPDATE_SIGNING_KEY` 和 `UPDATE_PUBKEY`，以后的发布不再需要 `unsigned_updates` | 所有者，约 10 分钟 |
| H4 | 3 人各 20 分钟的试用（从没下过、约 20 级、业余段位），按 `docs/usability.md` 的流程 | 所有者组织 |
| F1 | “关于”页加一行 GitHub Issues 链接（改一行文案） | 可以随 v18.4 |
| H1 | 真机上点一次“设置 → 引擎 → 测速”，记下 Metal 和 AVX2 的数字；同时用于 §3.4 的网络测速 | 有 Mac / PC 的人 |

### 2.3 v19 什么时候才需要

满足下面任一条，才进入 v19：

- **提高最低 macOS 版本。** 原因可能是 Zig 0.17+ 要求 macOS 15，或者某个关键平台特性只在 Safari 26 以上才有。这是兼容性破坏，旧系统用户收不到更新，应在发布说明里提前一版预告。
- **存储格式变化。** 例如对局改为按棋谱树分文件存储，备份格式随之变化。目前没有这个需要。
- **更换原生 SDK。** 只有当 0.20 那条线补上子进程、原生扩展点、文件对话框、文件关联和带校验的自动更新时才值得重新评估（§3.1）。按现在的进度，至少不是下一版的事。

---

## 3. 底层组件逐项评估

### 3.1 原生 SDK：@native-sdk/cli 0.11.1（最新稳定）→ 0.20.0-next.5（预发布）

**0.20 是另一个产品。**
- README：把 HTML/CSS/TypeScript 预先编译成机器码（scriptc），应用运行时“不需要浏览器、WebView 或 JavaScript 引擎”，只支持 HTML/CSS/DOM 的一个子集，属于实验性质。
- 原生层改为 C/Objective-C/C++，没有 Zig 外壳，也没有 `app.zon`。

**本应用迁不过去，阻碍按严重程度排列：**

| # | 阻碍 | 依据 |
| --- | --- | --- |
| 1 | **没有子进程 API**：无法以 stdin/stdout 驱动 KataGo，而分析是应用的核心 | `runtime/host.ts` 不暴露 spawn；`child_process` 只出现在构建用的 CLI 代码里 |
| 2 | **不能加自己的原生代码**：宿主函数集固定（`host/ffi.json`）。`durable.zig`（断电安全写入）、`instance.zig`（单实例）、`macos_open.m`（打开文档）、`win_close.zig`、更新器都无处安放 | `host/ffi.json` |
| 3 | 没有打开/保存对话框，也不能写文件：导入导出 SGF、数据文件夹都做不了 | `runtime/host.ts` 只有 `hostFileRead`、`hostFileSize` |
| 4 | 自动更新只有“检查”，下载和替换是“下一阶段”，也没有签名或校验 | `runtime/updates.ts` 文件头注释 |
| 5 | 没有文件关联和 MSI：双击 `.sgf`、Windows 安装程序都会消失 | `dist/native.js` 中没有相关实现 |
| 6 | 全部 6 万行 JS 要在 scriptc 下编译（不支持原型反射、不支持 eval），`Intl` 是否可用未核实 | `runtime/worker.ts` 文件头注释 |

**0.11 这条线的维护：**
- `latest` 仍是 0.11.1（11-09）；
- 开发已经转向 0.20（`next`，11-25）；
- 判断：0.11 以后可能只有零星修复。

**建议：**
- 锁定 0.11.1（`package.json` 已是精确版本）；
- 保留现有的自制模块，它们大多是在补 0.11 的空白：
  - **更新器：** SDK 的更新源只接受 `macos-aarch64`、`macos-x86_64`，没有 Windows 和 MSI（`src/updater/feed.zig:79`）；
  - **打开文档：** SDK 的 macOS 宿主没有 open-documents 处理；
  - **单实例、关闭钩子：** SDK 没有；
  - **存储：** SDK 的 store/sqlite/persist 是 Zig 内部的 effect，网页调不到；
  - **代理：** 自己处理。
- 每个次版本查看一次 0.20 有没有加上子进程和原生扩展点。

**0.11.1 里没用上、值得用的：**

| 能力 | 结论 | 说明 |
| --- | --- | --- |
| 最近打开的文件（`recent_documents`） | **采用** | 内置桥 `os.addRecentDocument`（`src/runtime/builtin_bridge.zig:340`），Windows 上调用 `SHAddToRecentDocs`。导入或打开 SGF 后加入 Dock 和跳转列表，正适合棋谱文件。需要开这一项能力，并只放行这一条内置命令，不能重新打开整个窗口接口（N8）。小改动 |
| Windows 菜单栏 | **不用原生的**；在页面里补菜单按钮 | SDK 支持（`native_sdk_windows_set_menus`），但 Win32 菜单条会出现在页面画的标题栏上方，和 `hidden_inset_tall` 冲突。Windows 用户今天用不到 Alt 键的菜单，在页面标题栏放一个“菜单”按钮更合适 |
| 声明式桥权限（`bridge.commands[].permissions/origins`） | 可选 | 让权限集中写在一处，便于审计；现在代码里的检查等价，收益小 |
| SDK 的 DMG 打包 | 不用 | 没有 MSI，只能替换一半，不如现在的脚本 |
| 通知、钥匙串、托盘、URL scheme、原生视图/GPU 表面、Chromium（CEF） | 不用 | 应用没有对应需要；CEF 要多 150 MB 以上，还要单独签名 |

### 3.2 Zig 0.16.0 → 0.17.1（2026-11-02）

- **好处：**
  - `zig build` 配置和执行分进程，构建缓存改为二进制格式，构建更快；
  - LLVM 22；
  - 增量编译只在 x86_64-linux 上基本可用，对 macOS 和 Windows 开发帮助不大；
  - `std.Io` 只多了 `Semaphore.waitTimeout`，大改动在 0.16，已经吃下。
- **风险：**
  - 0.17 的系统支持表从“macOS 13.0”变成“Darwin 15.0+”，很可能意味着最低 macOS 15（未核实，升级前必须确认）；
  - 破坏性改动多：去掉 `@cImport`（`macos_open.m` 等的头文件引用要改走独立的 translate-c）、`std.builtin` 改名为 `std.lang`、`DebugAllocator` 改名为 `SafeAllocator`、Build API 改名；
  - SDK 0.11.1 本身用 0.16 写成，升级 Zig 等于要自己维护一份 SDK 的改动。
- **建议：** 留在 0.16。只有决定提高最低 macOS 版本时（v19）才一起评估。

### 3.3 系统 WebView（WKWebView / WebView2）

**实际下限：**
- macOS 13 上的 Safari 最多到 18.x：Safari 26 只支持 Sonoma 和 Sequoia，Ventura 2025 年 9 月后不再更新 Safari；
- WKWebView 随系统的 WebKit，所以最低按 **Safari 16.1–18.6** 考虑，取决于用户是否更新过；
- WebView2 随 Edge 稳定版（Chromium 144 以上），下面的特性都有。

| 特性 | Safari 最低版本 | 用法 |
| --- | --- | --- |
| `:has()`、`inert`、容器尺寸查询、CSS 嵌套、Intl.Segmenter、Web Audio | ≤ 16.5 | 可以直接用。应用已在用 `inert` 和容器查询 |
| Worker 中的 OffscreenCanvas 2D | 16.4 | 可以用。棋盘绘制目前没有性能问题，**不建议**为了用而用 |
| Popover | 17.0 | **带回退采用**：菜单、提示、下拉。可以去掉一部分自己的定位、点外部关闭、Esc 关闭代码；不支持时退回现在的实现 |
| `@starting-style`、`text-wrap: balance` | 17.5 | **采用**：菜单和提示的进场动画不再需要 JS 计时；标题均衡折行。不支持时只是没有动画或正常折行，天然回退 |
| 同文档 View Transitions | 18.0 | **带回退采用**：Today ↔ Play ↔ 复盘的切换；对局结束“棋盘变成复盘”这一刻最有价值。要尊重 `prefers-reduced-motion` |
| 锚点定位、滚动驱动动画、WebGPU、`text-wrap: pretty`、`field-sizing`、Navigation API、Temporal | 26 以上 | **不用**，或只做渐进增强。棋盘不需要 WebGPU |

### 3.4 KataGo 1.18.1 → 1.18.2（2026-08-30）

- **1.18.2 只改进 CUDA 在 Turing 显卡上的速度。** 发布说明建议 Eigen 和 Metal 用户留在 1.18.1。应用用的正是 Eigen 和 Metal，**引擎不用升级**。
- **新一代网络：**
  - 1.17.0 起各主要后端都支持 transformer 网络，Metal/CoreML 的支持来自社区贡献，并修复了一个大的 Metal 内存泄漏；
  - 1.17.1 发布了三个 transformer 网络，其中最小的 `b10c384h6nbttflrs`，说明里写“每个访问点比最强的 b18 主线网络更强，速度通常相当或更快”；
  - 当前最强是 `kata1-tf3-b11c768` 系列（约 14637 Elo，2026-11-01）；较小的 `tf3-b10c512` 约 14171 Elo；应用的“强”网络 `b18c384nbt-s9996604416` 约 13625 Elo。
- **新的分析选项：**
  - 1.17：`allowMoves` 可以按一方设置，`kata-raw-nn` 可以带颜色参数；
  - 1.16.5：`includeNoResultValue`，给出三劫无胜负的概率。

**建议：**

| 事项 | 结论 | 条件 |
| --- | --- | --- |
| 可选的“强”网络换成 transformer 网络（候选 `b10c384h6nbttflrs`、`tf3-b10c512`） | **v18.4 的主要内容** | 先在 Eigen AVX2 和 Metal 上测速（H1）。transformer 在 CPU 上的速度**未核实**，测下来比 b18 慢就不换。要同时更新 `models.zig` 的固定地址和 SHA256、许可说明、`SECURITY.md` |
| 内置的 b6c96 和对手棋力校准 | **不动** | 各级对手是用 b6c96 测量出来的（`scripts/calibrate-strength.mjs`），换网络就要重新校准，所有人的棋力估计都会漂移 |
| 人类风格模型 `b18c384nbt-humanv0` | 不变 | 已经在用（`katago.js` 的 `humanSLProfile`），仍是最新 |
| 按一方限制 `allowMoves` | 采用 | 让“从这里再试一次”和练习题里的“换你来下”只分析该下的一方 |
| `includeNoResultValue` | 不用 | 三劫无胜负对学习者几乎没有意义 |
| ONNX（OpenVINO / DirectML）Windows GPU 后端 | 不用 | 要多带一个后端，也多一种出错的方式 |

### 3.5 前端工具链

| 组件 | 当前 → 最新 | 值得用的 | 结论 |
| --- | --- | --- | --- |
| Preact | 11.2.0（最新） | 11 已经吃下：Portal 进核心，子节点重排更省；11.1 起 `@preact/signals` 需要 ≥ 2.11.4 | **评估采用 signals**：只用于分析的实时数据（胜率曲线、所有权、主变化）。KataGo 每秒多次推送时，只更新用到它的组件，不重渲整棵树。先在 `play-perf` 里量出收益再决定 |
| TypeScript | 7.0.2（最新，Go 原生实现） | 全量检查快 8–12 倍 | 已经在用。7.0 不再识别 JSDoc 的 `@enum`、`@class`、Closure 风格的函数类型和后缀 `!`。现在 `typecheck` 通过，说明没有用到，**保持** |
| esbuild | 0.28.2（最新） | `with {type:'text'}` 导入、`es2025` 目标 | 无需动作 |
| Playwright | 1.65.1 → 1.65.2 | 1.63：`reducedMotion`、`forcedColors`、`contrast` 测试选项；1.62：WebP 基线；1.64：`--update-snapshots=missing` | **采用前两项**：给“减少动态效果”和高对比度棋盘加视觉基线；基线改为 WebP。注意 1.65 改了可访问名称的计算，`getByRole` 要复查 |
| ESLint、globals | 10.15 → 10.16、17.14 → 17.15 | 补丁 | 随 v18.4 升级 |
| @sabaki/go-board | 1.4.3（2022 年后无发布） | — | 只在 `rules.js` 和 `story.js` 里用。代码小而稳定，**保持**；如果它出问题，就把它并入仓库自己维护（MIT），不换库 |

---

## 4. v18.4 范围（建议）

**必须：**
1. F1：反馈入口。
2. 依赖补丁升级：eslint、globals、playwright 1.65.2，并复查 `getByRole`。
3. “最近打开的文件”（§3.1）：只放行一条内置命令；`shell-files` 测试保证窗口接口仍然关闭。

**应该（按顺序，每项都可以单独放弃）：**
4. 强网络换代（§3.4）：H1 测速通过才做。
5. Popover 和 `@starting-style` 替换菜单、提示的自制逻辑，带回退；界面测试覆盖不支持 Popover 的路径。
6. View Transitions：棋盘变成复盘、在四个地方之间切换；尊重“减少动态效果”。
7. 视觉基线加 `reducedMotion` 和 `forcedColors`；基线改为 WebP。
8. Windows 标题栏的菜单按钮（键盘可达）。
9. `allowMoves` 按一方设置。
10. signals：先测量，收益不明显就不做。

**不做：**
- 迁移到 SDK 0.20；
- 升级 Zig 0.17；
- 提高最低 macOS 版本；
- WebGPU 或 OffscreenCanvas 棋盘；
- CEF；
- 系统通知、托盘。

---

## 5. 风险

| 风险 | 影响 | 对策 |
| --- | --- | --- |
| SDK 0.11 不再维护，以后出现 macOS 或 WebView2 的兼容问题没人修 | 高（长期） | 锁定版本，原生层保持薄；记录用到的 SDK 接口清单（§3.1 已列）；必要时把 SDK 并入仓库，按 Apache-2.0 自行打补丁 |
| Zig 0.17 要求 macOS 15 | 中 | 留在 0.16；把最低系统版本的决定和 v19 绑在一起 |
| transformer 网络在 CPU 上慢 | 中 | 测速是换网络的前提，不达标就不换 |
| 用户极少，所有改动都没人验证 | 高 | §2.2 的门槛先于任何功能 |

---

## 6. 仍需要所有者或真人

与 `docs/review-v18-zh.md` §6 相同，没有新增：

- **O1：** 更新签名；
- **O2：** Developer ID 和 Windows 代码签名证书，有了以后补做 `codesign -R`；
- **H1–H5：** 真机测速、强棋手复核课程、母语者看文案、三人试用、在 1 倍屏上看深色主题手顺里的黑点。

---

## 7. 为什么不建议更激进

- **“重写到 0.20，得到更小、更快、无 WebView 的应用”：** 今天做不到（§3.1 的阻碍 1 和 2）。即使将来能做，也是一次完整重写，而应用还没有真实用户来证明值得。
- **“换到最强网络，做职业级复盘”：** 最强的 b11c768 在 CPU 上会很慢。应用的定位是教学：b6c96 对弱棋手已经足够强，可选网络服务的是更高的棋力，所以选“每秒算得够多”的网络，而不是最强的。
- **“趁大版本加在线对弈或账号”：** 违背“离线、不收集数据”的定位（README “Offline by design”）。

---

## 8. 来源

- KataGo 发布说明：https://github.com/lightvector/KataGo/releases （v1.17.0、v1.17.1、v1.18.2）
- KataGo 网络列表：https://katagotraining.org/networks/
- Zig 下载与发布说明：https://ziglang.org/download/index.json 、https://ziglang.org/download/0.17.0/release-notes.html
- WebKit 发布说明：https://webkit.org/?p=17330 、https://webkit.org/?p=17640 、https://webkit.org/?p=17798 ；Safari 26 系统要求：https://www.macrumors.com/2025/07/29/safari-26-beta-macos-sequoia-sonoma/
- Preact v11 升级指南：https://preactjs.com/guide/v11/upgrade-guide
- TypeScript 7.0：https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/
- Playwright 发布说明：https://playwright.dev/docs/release-notes
- esbuild 变更记录：https://github.com/evanw/esbuild/blob/main/CHANGELOG.md
- 原生 SDK：`node_modules/@native-sdk/cli`（0.11.1）；`npm pack @native-sdk/cli@0.20.0-next.5`

---

## 附录：v18.4 做了什么（2026-12-03）

| # | 结论 | 说明 |
| --- | --- | --- |
| F1 反馈入口 | 已做 | 设置 → 关于 →“问题与建议”：`studio.openFeedback` 打开固定的 Issue 页面（与 `studio.openReleasePage` 共用打开逻辑和浏览器回退），页面不能指定地址 |
| 依赖补丁 | 已做 | eslint 10.16.0、globals 17.15.0、playwright 1.65.2；`getByRole` 相关的界面检查全部通过 |
| 最近打开的文件 | 已做 | 从对话框、Finder/资源管理器、双击或拖放打开的 `.sgf` 进入系统的最近文档（Dock、跳转列表）。在原生代码里直接调用 SDK 的平台服务，页面的窗口接口仍然关闭（N8 不变） |
| 强网络换代 | **不换** | 在本机（4 核，Eigen AVX2，4 线程，每步 200 次访问）测速：b18c384nbt 每秒 14.5 次访问；`kata1-tf2-b10c384` 用了 b18 六倍以上的 CPU 时间仍没跑完 10 个局面。同样时间里分析会更弱，所以 CPU 版不换。Metal 版是否合适，要有 Mac 的人测（H1） |
| Popover、`@starting-style` | 不做 | 菜单的进场动画用关键帧已经在 Safari 16 上生效；菜单关闭时直接卸载，用不到退场动画。Popover 进入顶层后，要保持菜单贴着按钮，需要锚点定位（Safari 26）或更多 JS，与“减少自制代码”相反 |
| View Transitions | 已做（补全） | 切换页面的淡入淡出早已用上；补上对局结束、棋盘变成复盘的那一刻。只在完整动态效果下 |
| 无障碍视觉基线 | 已做 | 新增“强制颜色”（Windows 高对比度）下 6 个页面的基线，并修掉它发现的两个问题：玩家名旁和手顺里的棋子点消失；设置里的开关看不见。“减少动态效果”对静态截图没有差别，不加基线 |
| WebP 基线 | 不做 | 基线比较用 pngjs + pixelmatch；换 WebP 要多一个解码依赖，收益只是仓库体积 |
| Windows 菜单按钮 | 已做 | 侧栏顶部的“菜单”：与 macOS 菜单栏同一份定义（`app.jsx` 的 `pageMenuItems`），显示 Ctrl 快捷键，开关项是 `menuitemcheckbox` |
| 按一方设置 `allowMoves` | 不做（评估有误） | 应用的练习题由自带的解题器判定，“从这里再试一次”分析的就是该下的一方，没有需要限制候选点的地方。§3.4 里的建议是错的 |
| Preact signals | 不做 | store 已经按“切片”只重渲用到的组件（`updateSlice`、`follow`），`play-perf` 的预算一直通过，没有可测的收益 |

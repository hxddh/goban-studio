# Goban Studio

[English](README.md) · **中文**

安静、离线的围棋应用，支持 macOS 和 Windows。从第一颗子学起，和你选定级别的电脑下棋，每一局都能用 KataGo 复盘。

![对局](docs/screenshots/game-zh.webp)

**语言：** 中文 · English · 한국어 · 日本語  
**棋盘：** 9 路、13 路、19 路，日本、中国、韩国规则，可设贴目和让子（最多九子，9 路最多五子）

## 能做什么

- **今天**：接着下没下完的棋，或重下上一局里最亏的一手；今天的练习和你的进步也在这里。
- **下棋**：从 30 级到 8 段选一个对手。7 段以下的对手按同级别真人的下法落子。对局时窗口里只有棋盘、两位棋手和四个按钮；指针移到右栏，其他内容才出现。可以开指导棋：只在关键失误时停下来，说明原因。
- **复盘**：下完就在同一块棋盘上复盘。最多三个关键手，一次看一手：标题直接说错在哪，下面是原因、损失和更好的下法，棋盘会自己演示。KataGo 核实两遍才显示，说不准的原因不说。还有整盘的形势曲线、变化图、评注，也可以从任意局面接着下。
- **练习**：每天一条短路径。23 个单元 104 课，543 道题，384 道全局选点题，你自己棋里的失误也会变成题。
- **棋谱**：你的对局、20 局名局、定式与布局。支持导入导出 SGF，也能导出图片。

所有内容都可以用键盘和读屏软件操作。

| 复盘 | 深色界面 |
| --- | --- |
| ![复盘](docs/screenshots/review-zh.webp) | ![深色界面](docs/screenshots/game-dark-zh.webp) |

## 下载和第一次打开

到[发布页](https://github.com/hxddh/goban-studio/releases)下载。

| 平台 | 文件 | 第一次打开 |
| --- | --- | --- |
| macOS 13 或更高（Apple 芯片） | `GobanStudio-macOS-arm64.dmg` | 把应用拖到“应用程序”再打开。系统提示无法验证时先关掉提示；macOS 15 或更高在“系统设置 → 隐私与安全性”里点**仍要打开**，macOS 14 或更早右键点应用，选“打开”。 |
| Windows（x64） | `GobanStudio-Windows-x64.msi` | 双击安装，不需要管理员权限。出现 SmartScreen 时点“更多信息 → 仍要运行”。 |
| Windows（x64）免安装 | `GobanStudio-Windows-x64.zip` | 解压到任意可写的文件夹，运行 `bin\goban-studio.exe`。 |

`.dmg` 和 `.msi` 约 215 MB，自带全部网络，装好就能离线使用。`.zip` 约 20 MB，不带两个大网络，应用会提示下载。

**安装包没有代码签名**，所以第一次打开时系统会警告。每个文件的校验值在发布页的 `SHA256SUMS` 里。Intel 芯片的 Mac 请用第 23 版，那是最后一个支持它的版本。

## 你的数据

棋局、进度和设置只存在你的电脑上，不需要账号，也不上传。只有你同意时，应用才联网检查更新或下载网络。

| | 文件夹 |
| --- | --- |
| macOS | `~/Library/Application Support/dev.hxddh.gobanstudio` |
| Windows | `%LOCALAPPDATA%\dev.hxddh.gobanstudio\Data` |

更新或删除应用不会动这些数据。“设置 → 数据”可以导出备份。

## 开发

构建、测试和发布的说明见[英文 README](README.md)、[`CONTRIBUTING.md`](CONTRIBUTING.md) 和 [`docs/design.md`](docs/design.md)。

# 此刻 与你 · Here With You

一间海边自习室。雨晴戴上耳机做作业，你在旁边用番茄钟陪她。默认安静，点人物才会说一句话。

macOS、Android、Windows 原生版：**Tauri 2 + Vite + TypeScript**，像素画面为整数索引色合成，离线可用、无账号、无广告、无遥测。

![书桌 · macOS 原生版](docs/native-macos.png)

## 下载

到 [Releases](../../releases) 取最新构建：

|平台|文件|说明|
|---|---|---|
|macOS（Apple Silicon）|`HereWithYou_2.0.0_aarch64.dmg`|ad-hoc 签名、未公证。首次打开请右键 → 打开，或 `xattr -dr com.apple.quarantine "/Applications/Here With You.app"`|
|Android（arm64-v8a）|`HereWithYou_2.0.0_aarch64.apk`|系统 WebView，Android 7.0+。允许「安装未知来源应用」后侧载；启动图标为雨晴头像（自适应 / 圆形）|
|Windows 10/11（x64）|`HereWithYou_2.0.0_x64-setup.exe`|NSIS 安装包（也可用 `HereWithYou_2.0.0_x64_en-US.msi`）。需要系统 WebView2 运行时，Windows 11 自带，Windows 10 由安装包引导安装|

## 是什么

- **书桌**：番茄钟（默认 25 / 5 / 15 分钟）与本地时钟随时切换；切页、切时钟、旋转屏幕、缩成小窗都不会重置计时。到点只点亮一枚进度印记，第四轮后建议长休息。
- **窗外**：清晨 / 日间 / 黄昏 / 夜间 × 晴 / 多云 / 雨 / 雪 / 雾 / 雷雨，24 组调色板实时重绘；现实时间或手动固定；晴夜晚有海鸥、月亮和星点。联网天气仅在主动选择城市后按城市中心坐标查询 Open-Meteo。
- **日历 / 计划 / 笔记**：周一开头的月历，专注 / 计划 / 笔记三色标记；计划按 1–99 个番茄估时，`去专注` 载入书桌；笔记可搜索、置顶、编辑、删除。
- **学习记录**：今日进度、连续天数、累计时长、7 / 30 天趋势、四时段分布、任务用时前五与逐条明细，点柱形可跳到当日。
- **TXT 导入导出**：UTF-8 BOM + CRLF，上半可读、下半 JSON（`--- QUIET-DESK/2 ---`），兼容 v1。两台设备各自导出、互相增量合并，按 ID 去重；已结束记录只追加，计划与笔记按 `updatedAt` 取新，删除带标记。运行中的倒计时不跨设备迁移。
- **白噪音**：用户点开才播放，音量可调；切后台、锁屏即淡出。默认静音、不请求麦克风。

|手机 · 夜雪（浏览器版截图）|Android 原生版|小窗 · 置顶|日历|学习记录|
|---|---|---|---|---|
|![手机](checks/mobile.png)|![Android](docs/native-android.png)|![macOS 小窗](docs/native-macos-mini.png)|![日历](checks/calendar.png)|![记录](checks/report-example.png)|

## 平台特性

**macOS**

- 菜单栏图标（模板图）+「显示书桌 / 小窗陪伴 / 退出」。关闭窗口只隐藏，点 Dock 图标或托盘菜单恢复；退出用 Cmd+Q 或托盘菜单。
- 「小窗」把同一窗口缩为 420×338 的紧凑陪伴窗，**默认不置顶**；小窗里可点图钉置顶，Esc 或 ← 还原。
- 导出走系统「另存为」；记住窗口尺寸与位置。
- 记住的偏好里可开启「到点系统通知 · 仅本机」（默认关，需系统授权；被拒绝时退回应用内提示）。

**Android**

- 手机端只在应用内陪伴，不做悬浮窗或后台保活；竖屏底部导航，横屏并排布局，旋转不丢计时。
- 导出写入缓存目录后交给系统分享面板（可存到「文件」、网盘、邮件等）；导入用系统文件选择器。
- 到点通知同样默认关闭；开启时使用静默通知渠道 `timer`。提醒只是提示，结算始终按 `deadlineMs` 进行。
- 状态栏、刘海与输入法 insets 由 `MainActivity` 处理，Android 15+ 边到边也不会被遮挡。

**Windows**

- 由 GitHub Actions `windows-build` 工作流在 Windows 运行器上编译打包（NSIS + MSI）；安装包与程序图标取自 `src-tauri/icons/icon.ico`（雨晴头像）。
- 与 macOS 相同的系统能力：系统「另存为」导出、小窗陪伴（420×338，默认不置顶、可图钉置顶）、记住窗口尺寸与位置、静默到点通知（默认关闭）。
- 与 macOS 的差异：没有托盘入口，关闭窗口即退出应用。

**共同**

- 正式版用 SQLite（WAL）事务持久化：`live`（revision + 当前文档）、`settings`、`sessions` 三表，revision 比对失败或写盘失败会回滚并保留旧状态。浏览器预览退回 localStorage。
- 网页 CSP 只放行自身资源、Tauri IPC 与 `https://api.open-meteo.com`；不加载远程字体或脚本。

## 开发

需要 Node ≥ 22；构建原生包另需 Rust stable 与对应平台工具链（macOS：Xcode 命令行工具；Android：JDK 17+、Android SDK platform 36+、build-tools、NDK 28、Rust 目标 `aarch64-linux-android` 与 `armv7-linux-androideabi`）。

```sh
npm install
npm run dev            # 浏览器预览（Vite，127.0.0.1:1420）
npm run build          # tsc --noEmit && vite build
npm test               # 纯逻辑单测（计时状态机、TXT 契约与合并）
npm run check          # 系统 Chrome 无头回归，截图输出到 checks/
npm run tauri dev      # 原生调试
npm run tauri build    # macOS .app + .dmg
npx tauri android build --apk --target aarch64 --target armv7   # Android APK
```

Windows 安装包在 Windows 上执行 `npm run tauri build` 产出（NSIS `.exe` 与 MSI），仓库自带 `.github/workflows/windows.yml` 可在 GitHub Actions 的 Windows 运行器一键构建（Actions → windows-build → Run workflow）。

Android 构建前设置 `ANDROID_HOME`、`NDK_HOME`、`JAVA_HOME`；`src-tauri/gen/android` 已随仓库提交（含 `MainActivity.kt` 的 insets 处理与 `SharePlugin.kt` 的分享 Intent）。仓库不含任何签名密钥：自行发布时在 `src-tauri/gen/android/keystore.properties` 写入 `storeFile`、`storePassword`、`keyAlias`、`keyPassword`（该文件已 gitignore），`app/build.gradle.kts` 会自动启用 release 签名；没有该文件时产出未签名 APK。

## 文档

1. [技术选型和四端实现](docs/01-技术选型.md)
2. [产品体验与计时状态](docs/02-产品与交互.md)
3. [TXT 契约、存储和天气](docs/03-存储与天气.md)
4. [美术与动画图集](docs/04-美术与动画.md)
5. [排版和测试](docs/05-界面与验收.md)
6. [交接任务](docs/06-交接任务.md)
7. [原生工程：架构、构建与验收记录](docs/07-原生工程.md)

## 数据与隐私

- 所有学习数据只保存在本机 SQLite；没有服务器、账号或云同步。TXT 未加密，可能包含任务名与笔记正文，分享前请检查。
- 只有选择「联网获取」天气并选定城市后，才向 Open-Meteo 发送该城市中心坐标；其余功能完全离线。
- 许可与素材来源见 [LICENSES.md](LICENSES.md)。
